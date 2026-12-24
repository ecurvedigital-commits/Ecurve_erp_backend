// Loads the BSC sheet into the database.
//   node scripts/seedBsc.js                       -> dry run, only shows name matching + totals
//   node scripts/seedBsc.js --apply [--month=12 --year=2026] [--award="Om Kumar"]
require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/user.model");
const BscScore = require("../models/bscScore.model");
const BscAward = require("../models/bscAward.model");
const { METRIC_KEYS, computeTotal } = require("../utils/bsc");

// Order: attendance, sales, discipline, ontimeDelivery, customerRelation,
//        customerRetainer, marketing, office5s
const SHEET = [
  ["Jitendra Chauhan", [5, 50, 5, 5, 10, 10, 10, 5], [20, 50, 100, 40, 80, 80, 50, 50]],
  ["Kumari Kanchan", [5, 20, 5, 20, 20, 20, 5, 5], [20, 50, 100, 60, 80, 80, 50, 50]],
  ["Harshit Kumar", [5, 20, 10, 40, 5, 5, 10, 5], [50, 50, 100, 60, 80, 80, 50, 50]],
  ["Deepika", [20, 5, 10, 10, 30, 10, 12, 3], [0, 50, 100, 100, 80, 80, 50, 50]],
  ["Shiva Kumar", [30, 5, 10, 35, 5, 10, 3, 2], [95, 50, 100, 20, 80, 80, 50, 50]],
  ["Om Kumar", [30, 5, 10, 15, 5, 10, 3, 22], [20, 50, 100, 95, 80, 100, 50, 50]],
  ["Avi Kumar", [30, 5, 10, 15, 5, 10, 3, 22], [100, 50, 100, 30, 80, 80, 50, 50]],
  ["Kashish", [20, 5, 10, 10, 30, 10, 12, 3], [60, 50, 100, 30, 80, 80, 50, 50]],
];

const arg = (name) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

(async () => {
  const apply = process.argv.includes("--apply");
  const now = new Date();
  const month = Number(arg("month")) || now.getMonth() + 1;
  const year = Number(arg("year")) || now.getFullYear();
  const awardName = arg("award");

  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  const users = await User.find({ role: { $ne: "admin" } })
    .select("name role")
    .lean();
  const findUser = (name) =>
    users.find((u) => norm(u.name) === norm(name)) ||
    users.find((u) => norm(u.name).startsWith(norm(name).split(" ")[0]));

  console.log(`${apply ? "APPLY" : "DRY RUN"} for ${month}/${year}\n`);
  const matched = {};
  for (const [name, weights, ach] of SHEET) {
    const user = findUser(name);
    const metrics = METRIC_KEYS.map((key, i) => ({
      key,
      weight: weights[i],
      achievement: ach[i],
    }));
    const total = computeTotal(metrics);
    console.log(
      `${name.padEnd(18)} -> ${user ? `${user.name} (${user.role})` : "NOT FOUND"}  total=${total}`,
    );
    if (!user) continue;
    matched[norm(name)] = user;
    if (apply) {
      await BscScore.findOneAndUpdate(
        { employee: user._id, month, year },
        { $set: { metrics, total } },
        { upsert: true, setDefaultsOnInsert: true },
      );
    }
  }

  if (awardName) {
    const user = findUser(awardName);
    console.log(`\nEmployee of the Month -> ${user ? user.name : "NOT FOUND"}`);
    if (apply && user) {
      await BscAward.findOneAndUpdate(
        { month, year },
        { $set: { employee: user._id } },
        { upsert: true, setDefaultsOnInsert: true },
      );
    }
  }

  if (!apply) console.log("\nNothing written. Re-run with --apply to save.");
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
