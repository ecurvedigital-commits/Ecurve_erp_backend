const mongoose = require("mongoose");
const User = require("../models/user.model");
const ContentCreatorContract = require("../models/contentCreatorContract.model");
const ContentCreatorTask = require("../models/contentCreatorTask.model");
const ContentCreatorVideo = require("../models/contentCreatorVideo.model");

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
          taskDate: { $gte: range.startDate, $lt: range.nextMonthDate },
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
          .populate("taskId", "topic description taskDate")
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
        tasks,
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

    const existingSubmission = await ContentCreatorVideo.findOne({
      taskId,
      creatorId: req.user.userId,
      reviewStatus: { $in: ["pending", "approved"] },
    });
    if (existingSubmission) {
      return res.status(409).json({
        success: false,
        message:
          existingSubmission.reviewStatus === "approved"
            ? "This task already has an approved video"
            : "This task already has a video awaiting review",
      });
    }

    const video = await ContentCreatorVideo.create({
      creatorId: req.user.userId,
      trainerId: task.trainerId,
      taskId: task._id,
      videoUrl: parsedUrl.toString(),
    });

    return res.status(201).json({
      success: true,
      message: "Video submitted for trainer review",
      video,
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
    const { creatorId, topic, description, taskDate } = req.body;
    if (
      !mongoose.isValidObjectId(creatorId) ||
      typeof topic !== "string" ||
      !topic.trim() ||
      typeof description !== "string" ||
      !description.trim() ||
      !isValidDateOnly(taskDate)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "creatorId, topic, description, and valid taskDate (YYYY-MM-DD) are required",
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

    const task = await ContentCreatorTask.create({
      creatorId,
      trainerId: req.user.userId,
      topic: topic.trim(),
      description: description.trim(),
      taskDate,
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
      filter.taskDate = { $gte: range.startDate, $lt: range.nextMonthDate };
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
    const { topic, description, taskDate } = req.body;
    if (!mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({
        success: false,
        message: "taskId must be a valid ID",
      });
    }

    if (
      (topic !== undefined && (typeof topic !== "string" || !topic.trim())) ||
      (description !== undefined &&
        (typeof description !== "string" || !description.trim())) ||
      (taskDate !== undefined && !isValidDateOnly(taskDate)) ||
      (topic === undefined && description === undefined && taskDate === undefined)
    ) {
      return res.status(400).json({
        success: false,
        message: "Provide a non-empty topic, description, or valid taskDate to update",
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

    if (topic !== undefined) task.topic = topic.trim();
    if (description !== undefined) task.description = description.trim();
    if (taskDate !== undefined) task.taskDate = taskDate;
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
      .populate("taskId", "topic description taskDate")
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

    video.reviewStatus = normalizedStatus;
    video.reviewedAt = new Date();
    video.reviewedBy = req.user.userId;
    video.reviewComment = comment ? comment.trim() : "";
    await video.save();

    const reviewedVideo = await ContentCreatorVideo.findById(video._id)
      .populate("creatorId", "name email")
      .populate("taskId", "topic description taskDate")
      .populate("reviewedBy", "name email role");

    return res.status(200).json({
      success: true,
      message: `Video ${normalizedStatus}`,
      video: reviewedVideo,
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
