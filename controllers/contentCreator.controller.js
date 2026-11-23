const mongoose = require("mongoose");
const User = require("../models/user.model");
const ContentCreatorContract = require("../models/contentCreatorContract.model");
const ContentCreatorTask = require("../models/contentCreatorTask.model");
const ContentCreatorVideo = require("../models/contentCreatorVideo.model");
const { uploadToCloudinary } = require("../config/cloudinary");

const getCurrentMonth = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const values = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }

  return `${values.year}-${values.month}`;
};

const getMonthRange = (monthValue) => {
  const month = monthValue || getCurrentMonth();
  if (
    typeof month !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
  ) {
    return null;
  }

  const [year, monthNumber] = month.split("-").map(Number);
  if (year < 1900 || year > 9999) {
    return null;
  }
  const start = new Date(Date.UTC(year, monthNumber - 1, 1) - 330 * 60 * 1000);
  const end = new Date(Date.UTC(year, monthNumber, 1) - 330 * 60 * 1000);
  const nextMonth =
    monthNumber === 12
      ? `${year + 1}-01`
      : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;

  return {
    month,
    start,
    end,
    startDate: `${month}-01`,
    nextMonthDate: `${nextMonth}-01`,
  };
};

const isValidDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const getTaskSchedule = (scheduleType, body) => {
  if (!["daily", "weekly", "monthly"].includes(scheduleType)) {
    return null;
  }

  if (scheduleType === "daily") {
    const taskDate = body.taskDate || body.periodStart;
    if (!isValidDateOnly(taskDate)) {
      return null;
    }

    return {
      scheduleType,
      periodStart: taskDate,
      periodEnd: taskDate,
      periodMonth: taskDate.slice(0, 7),
      taskDate,
    };
  }

  if (scheduleType === "weekly") {
    const weekStart = body.weekStart || body.periodStart;
    if (!isValidDateOnly(weekStart)) {
      return null;
    }

    const start = new Date(`${weekStart}T00:00:00.000Z`);
    if (start.getUTCDay() !== 1) {
      return null;
    }

    const weekEnd = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    return {
      scheduleType,
      periodStart: weekStart,
      periodEnd: weekEnd,
      periodMonth: weekStart.slice(0, 7),
      taskDate: weekStart,
    };
  }

  const month = body.month || body.periodMonth;
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return null;
  }

  const [year, monthNumber] = month.split("-").map(Number);
  if (year < 1900 || year > 9999) {
    return null;
  }
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    scheduleType,
    periodStart: `${month}-01`,
    periodEnd: `${month}-${String(lastDay).padStart(2, "0")}`,
    periodMonth: month,
    taskDate: `${month}-01`,
  };
};

const getLogoUrl = (value) => {
  if (value === undefined || value === null || value === "") {
    return "";
  }
  if (typeof value !== "string") {
    return null;
  }

  try {
    const url = new URL(value.trim());
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
};

const getCreatorProfile = async (req, res) => {
  try {
    const [creator, contract] = await Promise.all([
      User.findById(req.user.userId)
        .select("name email role phone designation department profilePhoto")
        .lean(),
      ContentCreatorContract.findOne({ creatorId: req.user.userId })
        .populate("trainerId", "name email")
        .lean(),
    ]);

    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        profile: creator,
        contract: contract
          ? {
              _id: contract._id,
              monthlyVideoTarget: contract.monthlyVideoTarget,
              monthlySalary: contract.monthlySalary,
              trainer: contract.trainerId || null,
            }
          : null,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getCreatorDashboard = async (req, res) => {
  try {
    const range = getMonthRange(req.query.month);
    if (!range) {
      return res.status(400).json({
        success: false,
        message: "month must be in YYYY-MM format",
      });
    }

    const creatorId = req.user.userId;
    const [
      creator,
      contract,
      tasks,
      videos,
      approvedVideos,
      pendingVideos,
      rejectedVideos,
    ] = await Promise.all([
        User.findById(creatorId)
          .select("name email role phone designation department profilePhoto")
          .lean(),
        ContentCreatorContract.findOne({ creatorId })
          .populate("trainerId", "name email")
          .lean(),
        ContentCreatorTask.find({
          creatorId,
          $or: [
            {
              periodStart: { $lt: range.nextMonthDate },
              periodEnd: { $gte: range.startDate },
            },
            {
              periodStart: { $exists: false },
              taskDate: { $gte: range.startDate, $lt: range.nextMonthDate },
            },
          ],
        })
          .populate("trainerId", "name email")
          .sort({ taskDate: 1, createdAt: -1 })
          .lean(),
        ContentCreatorVideo.find({
          creatorId,
          $or: [
            { submittedAt: { $gte: range.start, $lt: range.end } },
            { reviewedAt: { $gte: range.start, $lt: range.end } },
          ],
        })
          .populate(
            "taskId",
            "topic description title script taskDate scheduleType periodStart periodEnd periodMonth videoCount logoUrl status",
          )
          .populate("reviewedBy", "name email role")
          .sort({ submittedAt: -1 })
          .lean(),
        ContentCreatorVideo.countDocuments({
          creatorId,
          reviewStatus: "approved",
          reviewedAt: { $gte: range.start, $lt: range.end },
        }),
        ContentCreatorVideo.countDocuments({
          creatorId,
          reviewStatus: "pending",
          submittedAt: { $gte: range.start, $lt: range.end },
        }),
        ContentCreatorVideo.countDocuments({
          creatorId,
          reviewStatus: "rejected",
          reviewedAt: { $gte: range.start, $lt: range.end },
        }),
      ]);

    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }

    const taskVideos = tasks.length
      ? await ContentCreatorVideo.find({
          creatorId,
          taskId: { $in: tasks.map((task) => task._id) },
        })
          .populate("reviewedBy", "name email role")
          .sort({ submittedAt: -1 })
          .lean()
      : [];
    const videosByTask = new Map();
    for (const video of taskVideos) {
      const taskId = video.taskId.toString();
      const submissions = videosByTask.get(taskId) || [];
      submissions.push(video);
      videosByTask.set(taskId, submissions);
    }

    const dashboardTasks = tasks.map((task) => {
      const submissions = videosByTask.get(task._id.toString()) || [];
      const approvedCount = submissions.filter(
        (video) => video.reviewStatus === "approved",
      ).length;
      const pendingCount = submissions.filter(
        (video) => video.reviewStatus === "pending",
      ).length;
      const videoCount = task.videoCount || 1;

      return {
        ...task,
        scheduleType: task.scheduleType || "daily",
        title: task.title || task.topic,
        script: task.script || task.description,
        status:
          task.status ||
          (pendingCount > 0 || approvedCount > 0 ? "In Progress" : "Assigned"),
        videos: submissions,
        progress: {
          requiredVideos: videoCount,
          approvedVideos: approvedCount,
          pendingReview: pendingCount,
          rejectedVideos: submissions.filter(
            (video) => video.reviewStatus === "rejected",
          ).length,
          remainingVideos: Math.max(
            0,
            videoCount - approvedCount - pendingCount,
          ),
        },
      };
    });
    const tasksBySchedule = {
      daily: dashboardTasks.filter((task) => task.scheduleType === "daily"),
      weekly: dashboardTasks.filter((task) => task.scheduleType === "weekly"),
      monthly: dashboardTasks.filter((task) => task.scheduleType === "monthly"),
    };

    const monthlyVideoTarget = contract?.monthlyVideoTarget || 0;

    return res.status(200).json({
      success: true,
      data: {
        creator,
        month: range.month,
        contract,
        monthlySummary: {
          monthlyVideoTarget,
          monthlySalary: contract?.monthlySalary || 0,
          approvedVideos: approvedVideos,
          pendingVideos,
          rejectedVideos,
          remainingVideosToTarget: Math.max(
            0,
            monthlyVideoTarget - approvedVideos,
          ),
        },
        taskSummary: {
          total: dashboardTasks.length,
          assigned: dashboardTasks.filter(
            (task) => task.status === "Assigned",
          ).length,
          inProgress: dashboardTasks.filter(
            (task) => task.status === "In Progress",
          ).length,
          completed: dashboardTasks.filter(
            (task) => task.status === "Completed",
          ).length,
          daily: tasksBySchedule.daily.length,
          weekly: tasksBySchedule.weekly.length,
          monthly: tasksBySchedule.monthly.length,
        },
        tasks: dashboardTasks,
        tasksBySchedule,
        videos,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const submitCreatorVideo = async (req, res) => {
  try {
    const { taskId, videoUrl } = req.body;
    if (
      !mongoose.isValidObjectId(taskId) ||
      typeof videoUrl !== "string" ||
      !videoUrl.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid taskId and videoUrl are required",
      });
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(videoUrl.trim());
    } catch {
      return res.status(400).json({
        success: false,
        message: "videoUrl must be a valid HTTP or HTTPS URL",
      });
    }

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      return res.status(400).json({
        success: false,
        message: "videoUrl must use HTTP or HTTPS",
      });
    }

    const task = await ContentCreatorTask.findOne({
      _id: taskId,
      creatorId: req.user.userId,
    });
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Assigned content task not found",
      });
    }

    const activeSubmissionCount = await ContentCreatorVideo.countDocuments({
      taskId,
      creatorId: req.user.userId,
      reviewStatus: { $in: ["pending", "approved"] },
    });
    const taskVideoLimit = task.videoCount || 1;
    if (activeSubmissionCount >= taskVideoLimit) {
      return res.status(409).json({
        success: false,
        message: `This task allows ${taskVideoLimit} video submission(s); all slots are pending review or approved`,
      });
    }

    const video = await ContentCreatorVideo.create({
      creatorId: req.user.userId,
      trainerId: task.trainerId,
      taskId: task._id,
      videoUrl: parsedUrl.toString(),
    });
    task.status = "In Progress";
    await task.save();

    return res.status(201).json({
      success: true,
      message: "Video submitted for trainer review",
      video,
      task: {
        _id: task._id,
        status: task.status,
        videoCount: taskVideoLimit,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerContentCreators = async (req, res) => {
  try {
    const [creators, contracts] = await Promise.all([
      User.find({ role: "content_creator", isActive: { $ne: false } })
        .select("_id name email phone designation department profilePhoto")
        .sort({ name: 1 })
        .lean(),
      ContentCreatorContract.find({})
        .select("creatorId trainerId monthlyVideoTarget monthlySalary")
        .lean(),
    ]);

    const contractByCreator = new Map(
      contracts.map((contract) => [contract.creatorId.toString(), contract]),
    );
    const availableCreators = creators
      .filter((creator) => {
        const contract = contractByCreator.get(creator._id.toString());
        return (
          !contract ||
          !contract.trainerId ||
          contract.trainerId.toString() === req.user.userId
        );
      })
      .map((creator) => ({
        ...creator,
        contract: contractByCreator.get(creator._id.toString()) || null,
      }));

    return res.status(200).json({
      success: true,
      total: availableCreators.length,
      creators: availableCreators,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const setCreatorContract = async (req, res) => {
  try {
    const { creatorId } = req.params;
    const { monthlyVideoTarget, monthlySalary } = req.body;
    const target = Number(monthlyVideoTarget);
    const salary = Number(monthlySalary);

    if (
      !mongoose.isValidObjectId(creatorId) ||
      monthlyVideoTarget === undefined ||
      monthlyVideoTarget === null ||
      monthlyVideoTarget === "" ||
      monthlySalary === undefined ||
      monthlySalary === null ||
      monthlySalary === "" ||
      !Number.isInteger(target) ||
      target < 1 ||
      !Number.isFinite(salary) ||
      salary < 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Valid creatorId, positive integer monthlyVideoTarget, and non-negative monthlySalary are required",
      });
    }

    const creator = await User.findOne({
      _id: creatorId,
      role: "content_creator",
    }).select("_id name email isActive");
    if (!creator) {
      return res.status(404).json({
        success: false,
        message: "Content creator not found",
      });
    }
    if (creator.isActive === false) {
      return res.status(409).json({
        success: false,
        message: "Cannot create a contract for an inactive content creator",
      });
    }

    const currentContract = await ContentCreatorContract.findOne({ creatorId });
    if (
      currentContract?.trainerId &&
      currentContract.trainerId.toString() !== req.user.userId
    ) {
      return res.status(409).json({
        success: false,
        message: "This content creator already has a contract with another trainer",
      });
    }

    const contract = await ContentCreatorContract.findOneAndUpdate(
      { creatorId },
      {
        $set: {
          trainerId: req.user.userId,
          monthlyVideoTarget: target,
          monthlySalary: salary,
        },
        $setOnInsert: { creatorId },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).populate("trainerId", "name email");

    return res.status(200).json({
      success: true,
      message: "Content creator contract saved",
      contract,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This content creator was assigned to another trainer",
      });
    }
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const createCreatorTask = async (req, res) => {
  try {
    const {
      creatorId,
      topic,
      title: requestedTitle,
      description,
      script: requestedScript,
      taskDate,
      scheduleType: requestedScheduleType,
      videoCount: requestedVideoCount,
      logoUrl: requestedLogoUrl,
    } = req.body;
    const title = requestedTitle ?? topic;
    const script = requestedScript ?? description;
    const scheduleType = requestedScheduleType || "daily";
    const videoCount =
      requestedVideoCount === undefined || requestedVideoCount === ""
        ? 1
        : Number(requestedVideoCount);
    const schedule = getTaskSchedule(scheduleType, {
      ...req.body,
      taskDate,
    });
    const logoUrl = getLogoUrl(requestedLogoUrl);

    if (
      !mongoose.isValidObjectId(creatorId) ||
      typeof title !== "string" ||
      !title.trim() ||
      typeof script !== "string" ||
      !script.trim() ||
      !schedule ||
      !Number.isInteger(videoCount) ||
      videoCount < 1 ||
      logoUrl === null
    ) {
      return res.status(400).json({
        success: false,
        message:
          "creatorId, title, script, valid daily/weekly/monthly schedule, positive integer videoCount, and valid logoUrl are required",
      });
    }

    const contract = await ContentCreatorContract.findOne({
      creatorId,
      trainerId: req.user.userId,
    });
    if (!contract) {
      return res.status(404).json({
        success: false,
        message: "Set a contract with this content creator before assigning tasks",
      });
    }

    const uploadedLogoUrl = req.file
      ? await uploadToCloudinary(req.file.buffer, "content_creator_logos")
      : logoUrl;
    const task = await ContentCreatorTask.create({
      creatorId,
      trainerId: req.user.userId,
      topic: title.trim(),
      title: title.trim(),
      description: script.trim(),
      script: script.trim(),
      ...schedule,
      videoCount,
      logoUrl: uploadedLogoUrl,
    });

    return res.status(201).json({
      success: true,
      message: "Content task assigned",
      task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerCreatorTasks = async (req, res) => {
  try {
    const filter = { trainerId: req.user.userId };
    if (req.query.creatorId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.creatorId)) {
        return res.status(400).json({
          success: false,
          message: "creatorId must be a valid ID",
        });
      }
      filter.creatorId = req.query.creatorId;
    }

    if (req.query.month !== undefined) {
      const range = getMonthRange(req.query.month);
      if (!range) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      filter.$or = [
        {
          periodStart: { $lt: range.nextMonthDate },
          periodEnd: { $gte: range.startDate },
        },
        {
          periodStart: { $exists: false },
          taskDate: { $gte: range.startDate, $lt: range.nextMonthDate },
        },
      ];
    }

    const tasks = await ContentCreatorTask.find(filter)
      .populate("creatorId", "name email profilePhoto")
      .sort({ taskDate: 1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      total: tasks.length,
      tasks,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const updateCreatorTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    const {
      topic,
      title: requestedTitle,
      description,
      script: requestedScript,
      taskDate,
      scheduleType,
      videoCount: requestedVideoCount,
      logoUrl: requestedLogoUrl,
    } = req.body;
    const title = requestedTitle ?? topic;
    const script = requestedScript ?? description;
    const videoCount =
      requestedVideoCount === undefined || requestedVideoCount === ""
        ? undefined
        : Number(requestedVideoCount);
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "taskId must be a valid ID",
      });
    }

    if (
      (title !== undefined && (typeof title !== "string" || !title.trim())) ||
      (script !== undefined && (typeof script !== "string" || !script.trim())) ||
      (requestedVideoCount !== undefined &&
        (!Number.isInteger(videoCount) || videoCount < 1)) ||
      (requestedLogoUrl !== undefined && getLogoUrl(requestedLogoUrl) === null) ||
      (scheduleType !== undefined &&
        !getTaskSchedule(scheduleType, { ...req.body, taskDate })) ||
      (taskDate !== undefined &&
        scheduleType === undefined &&
        !isValidDateOnly(taskDate)) ||
      (req.file === undefined &&
        requestedLogoUrl === undefined &&
        title === undefined &&
        script === undefined &&
        requestedVideoCount === undefined &&
        taskDate === undefined &&
        scheduleType === undefined)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Provide valid title/script, schedule, videoCount, or logoUrl fields to update",
      });
    }

    const task = await ContentCreatorTask.findOne({
      _id: taskId,
      trainerId: req.user.userId,
    });
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Content task not found or not assigned by you",
      });
    }

    if (title !== undefined) {
      task.topic = title.trim();
      task.title = title.trim();
    }
    if (script !== undefined) {
      task.description = script.trim();
      task.script = script.trim();
    }
    if (requestedVideoCount !== undefined) task.videoCount = videoCount;
    if (scheduleType !== undefined) {
      Object.assign(task, getTaskSchedule(scheduleType, { ...req.body, taskDate }));
    } else if (taskDate !== undefined) {
      Object.assign(task, getTaskSchedule("daily", { taskDate }));
    }
    if (req.file) {
      task.logoUrl = await uploadToCloudinary(
        req.file.buffer,
        "content_creator_logos",
      );
    } else if (requestedLogoUrl !== undefined) {
      task.logoUrl = getLogoUrl(requestedLogoUrl);
    }
    await task.save();

    return res.status(200).json({
      success: true,
      message: "Content task updated",
      task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const deleteCreatorTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "taskId must be a valid ID",
      });
    }

    const task = await ContentCreatorTask.findOne({
      _id: taskId,
      trainerId: req.user.userId,
    });
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Content task not found or not assigned by you",
      });
    }

    const hasSubmissions = await ContentCreatorVideo.exists({
      taskId: task._id,
    });
    if (hasSubmissions) {
      return res.status(409).json({
        success: false,
        message: "A task with submitted videos cannot be deleted",
      });
    }

    await task.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Content task deleted",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const getTrainerCreatorVideos = async (req, res) => {
  try {
    const filter = { trainerId: req.user.userId };
    if (req.query.status !== undefined) {
      const status = String(req.query.status).toLowerCase();
      if (!["pending", "approved", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "status must be pending, approved, or rejected",
        });
      }
      filter.reviewStatus = status;
    }

    if (req.query.creatorId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.creatorId)) {
        return res.status(400).json({
          success: false,
          message: "creatorId must be a valid ID",
        });
      }
      filter.creatorId = req.query.creatorId;
    }

    if (req.query.month !== undefined) {
      const range = getMonthRange(req.query.month);
      if (!range) {
        return res.status(400).json({
          success: false,
          message: "month must be in YYYY-MM format",
        });
      }
      const dateField =
        filter.reviewStatus === "approved" || filter.reviewStatus === "rejected"
          ? "reviewedAt"
          : "submittedAt";
      filter[dateField] = { $gte: range.start, $lt: range.end };
    }

    const videos = await ContentCreatorVideo.find(filter)
      .populate("creatorId", "name email profilePhoto")
      .populate(
        "taskId",
        "topic description title script taskDate scheduleType periodStart periodEnd periodMonth videoCount logoUrl status",
      )
      .populate("reviewedBy", "name email role")
      .sort({ submittedAt: -1 });

    return res.status(200).json({
      success: true,
      total: videos.length,
      videos,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

const reviewCreatorVideo = async (req, res) => {
  try {
    const { submissionId } = req.params;
    const { status, comment } = req.body;
    const normalizedStatus =
      typeof status === "string" ? status.trim().toLowerCase() : "";

    if (
      !mongoose.isValidObjectId(submissionId) ||
      !["approved", "rejected"].includes(normalizedStatus)
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid submissionId and status (approved or rejected) are required",
      });
    }
    if (comment !== undefined && typeof comment !== "string") {
      return res.status(400).json({
        success: false,
        message: "comment must be a string",
      });
    }

    const video = await ContentCreatorVideo.findOne({
      _id: submissionId,
      trainerId: req.user.userId,
    });
    if (!video) {
      return res.status(404).json({
        success: false,
        message: "Video submission not found on your assigned creators",
      });
    }
    if (video.reviewStatus !== "pending") {
      return res.status(409).json({
        success: false,
        message: "Only pending video submissions can be reviewed",
      });
    }

    const task = await ContentCreatorTask.findOne({
      _id: video.taskId,
      trainerId: req.user.userId,
    });
    if (!task) {
      return res.status(409).json({
        success: false,
        message: "The assigned task for this video no longer exists",
      });
    }

    video.reviewStatus = normalizedStatus;
    video.reviewedAt = new Date();
    video.reviewedBy = req.user.userId;
    video.reviewComment = comment ? comment.trim() : "";
    await video.save();

    const approvedCount = await ContentCreatorVideo.countDocuments({
      taskId: task._id,
      reviewStatus: "approved",
    });
    if (approvedCount >= (task.videoCount || 1)) {
      task.status = "Completed";
      task.completedAt = new Date();
      task.completedBy = req.user.userId;
    } else {
      task.status = "In Progress";
      task.completedAt = null;
      task.completedBy = null;
    }
    await task.save();

    const reviewedVideo = await ContentCreatorVideo.findById(video._id)
      .populate("creatorId", "name email")
      .populate(
        "taskId",
        "topic description title script taskDate scheduleType periodStart periodEnd periodMonth videoCount logoUrl status",
      )
      .populate("reviewedBy", "name email role");

    return res.status(200).json({
      success: true,
      message: `Video ${normalizedStatus}`,
      video: reviewedVideo,
      task: {
        _id: task._id,
        status: task.status,
        completedAt: task.completedAt,
        completedBy: task.completedBy,
        approvedVideos: approvedCount,
        requiredVideos: task.videoCount || 1,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error",
    });
  }
};

module.exports = {
  getCreatorProfile,
  getCreatorDashboard,
  submitCreatorVideo,
  getTrainerContentCreators,
  setCreatorContract,
  createCreatorTask,
  getTrainerCreatorTasks,
  updateCreatorTask,
  deleteCreatorTask,
  getTrainerCreatorVideos,
  reviewCreatorVideo,
};
