const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const BASE_PORT = Number(process.env.PORT) || 3001;
const DATA_FILE = path.join(__dirname, "data.json");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const initialData = {
  households: [
    { id: 1, ownerName: "张三", building: "1栋", room: "101", phone: "13800000001" },
    { id: 2, ownerName: "李四", building: "2栋", room: "202", phone: "13800000002" }
  ],
  repairs: [
    { id: 1, householdId: 1, content: "楼道灯不亮", status: "待处理", createdAt: new Date().toISOString() }
  ],
  fees: [
    { id: 1, householdId: 1, month: "2026-04", amount: 260, paid: true },
    { id: 2, householdId: 2, month: "2026-04", amount: 280, paid: false }
  ]
};

function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2), "utf-8");
  }
}

function readData() {
  ensureDataFile();
  const raw = fs.readFileSync(DATA_FILE, "utf-8");
  return JSON.parse(raw);
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf-8");
}

function nextId(list) {
  return list.length ? Math.max(...list.map((item) => item.id)) + 1 : 1;
}

app.get("/api/health", (_, res) => {
  res.json({ ok: true, message: "物业管理系统运行中" });
});

app.get("/api/households", (_, res) => {
  const data = readData();
  res.json(data.households);
});

app.post("/api/households", (req, res) => {
  const { ownerName, building, room, phone } = req.body;
  if (!ownerName || !building || !room || !phone) {
    return res.status(400).json({ message: "请完整填写住户信息" });
  }
  const data = readData();
  const newItem = { id: nextId(data.households), ownerName, building, room, phone };
  data.households.push(newItem);
  writeData(data);
  return res.status(201).json(newItem);
});

app.get("/api/repairs", (_, res) => {
  const data = readData();
  res.json(data.repairs);
});

app.post("/api/repairs", (req, res) => {
  const { householdId, content } = req.body;
  if (!householdId || !content) {
    return res.status(400).json({ message: "请填写报修住户和内容" });
  }
  const data = readData();
  const household = data.households.find((h) => h.id === Number(householdId));
  if (!household) {
    return res.status(404).json({ message: "住户不存在" });
  }
  const newItem = {
    id: nextId(data.repairs),
    householdId: Number(householdId),
    content,
    status: "待处理",
    createdAt: new Date().toISOString()
  };
  data.repairs.push(newItem);
  writeData(data);
  return res.status(201).json(newItem);
});

app.patch("/api/repairs/:id/status", (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  const validStatus = ["待处理", "处理中", "已完成"];
  if (!validStatus.includes(status)) {
    return res.status(400).json({ message: "状态非法" });
  }
  const data = readData();
  const target = data.repairs.find((r) => r.id === id);
  if (!target) {
    return res.status(404).json({ message: "报修记录不存在" });
  }
  target.status = status;
  writeData(data);
  return res.json(target);
});

app.get("/api/fees", (_, res) => {
  const data = readData();
  res.json(data.fees);
});

app.post("/api/fees", (req, res) => {
  const { householdId, month, amount } = req.body;
  if (!householdId || !month || Number(amount) <= 0) {
    return res.status(400).json({ message: "请填写正确的费用信息" });
  }
  const data = readData();
  const household = data.households.find((h) => h.id === Number(householdId));
  if (!household) {
    return res.status(404).json({ message: "住户不存在" });
  }
  const newItem = {
    id: nextId(data.fees),
    householdId: Number(householdId),
    month,
    amount: Number(amount),
    paid: false
  };
  data.fees.push(newItem);
  writeData(data);
  return res.status(201).json(newItem);
});

app.patch("/api/fees/:id/pay", (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const target = data.fees.find((f) => f.id === id);
  if (!target) {
    return res.status(404).json({ message: "费用记录不存在" });
  }
  target.paid = true;
  writeData(data);
  return res.json(target);
});

function startServer(port) {
  const server = app
    .listen(port, () => {
      ensureDataFile();
      console.log(`Server running at http://localhost:${port}`);
    })
    .on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        console.warn(`Port ${port} is in use, trying ${port + 1}...`);
        startServer(port + 1);
      } else {
        console.error(err);
        process.exit(1);
      }
    });
  return server;
}

startServer(BASE_PORT);
