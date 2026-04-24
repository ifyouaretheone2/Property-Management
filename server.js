const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const BASE_PORT = Number(process.env.PORT) || 3001;
const DATA_FILE = path.join(__dirname, "data.json");

const ROLES = {
  ADMIN: "物业管理员",
  FINANCE: "财务",
  MAINTENANCE: "维修人员",
  OWNER: "业主"
};

const REPAIR_PRIORITIES = ["低", "中", "高", "紧急"];
const FEE_TYPES = ["物业费", "水费", "电费", "其他"];

app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

const initialData = {
  households: [
    { id: 1, ownerName: "张三", building: "1栋", room: "101", phone: "13800000001" },
    { id: 2, ownerName: "李四", building: "2栋", room: "202", phone: "13800000002" }
  ],
  users: [
    { id: 1, username: "admin", password: hashPassword("admin123"), role: ROLES.ADMIN, name: "系统管理员", phone: "13800000000", householdId: null },
    { id: 2, username: "finance", password: hashPassword("finance123"), role: ROLES.FINANCE, name: "财务小王", phone: "13800000003", householdId: null },
    { id: 3, username: "worker1", password: hashPassword("worker123"), role: ROLES.MAINTENANCE, name: "张师傅", phone: "13800000004", householdId: null, available: true },
    { id: 4, username: "worker2", password: hashPassword("worker123"), role: ROLES.MAINTENANCE, name: "李师傅", phone: "13800000005", householdId: null, available: true },
    { id: 5, username: "zhangsan", password: hashPassword("123456"), role: ROLES.OWNER, name: "张三", phone: "13800000001", householdId: 1 },
    { id: 6, username: "lisi", password: hashPassword("123456"), role: ROLES.OWNER, name: "李四", phone: "13800000002", householdId: 2 }
  ],
  repairs: [
    {
      id: 1,
      householdId: 1,
      content: "楼道灯不亮",
      status: "待处理",
      priority: "中",
      assignedWorkerId: null,
      images: [],
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      startedAt: null,
      completedAt: null,
      estimatedHours: 4,
      overtimeReminded: false,
      notes: ""
    }
  ],
  fees: [
    { id: 1, householdId: 1, type: "物业费", month: "2026-04", amount: 260, paid: true, paidAt: "2026-04-10T00:00:00.000Z", receiptNo: "R202604100001", reminders: 0 },
    { id: 2, householdId: 1, type: "水费", month: "2026-04", amount: 45, paid: false, paidAt: null, receiptNo: null, reminders: 1 },
    { id: 3, householdId: 1, type: "电费", month: "2026-04", amount: 120, paid: false, paidAt: null, receiptNo: null, reminders: 1 },
    { id: 4, householdId: 2, type: "物业费", month: "2026-04", amount: 280, paid: false, paidAt: null, receiptNo: null, reminders: 2 },
    { id: 5, householdId: 2, type: "水费", month: "2026-04", amount: 38, paid: false, paidAt: null, receiptNo: null, reminders: 1 },
    { id: 6, householdId: 2, type: "电费", month: "2026-04", amount: 95, paid: false, paidAt: null, receiptNo: null, reminders: 1 }
  ],
  receipts: [
    {
      id: 1,
      receiptNo: "R202604100001",
      householdId: 1,
      amount: 260,
      feeIds: [1],
      type: "物业费",
      month: "2026-04",
      paidAt: "2026-04-10T00:00:00.000Z",
      operatorId: 2
    }
  ],
  sessions: {}
};

function hashPassword(password) {
  return crypto.createHash("sha256").update(password + "property_salt_2026").digest("hex");
}

function verifyPassword(password, hash) {
  return hashPassword(password) === hash;
}

function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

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

function generateReceiptNo() {
  const now = new Date();
  const dateStr = now.getFullYear().toString() +
    (now.getMonth() + 1).toString().padStart(2, "0") +
    now.getDate().toString().padStart(2, "0");
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, "0");
  return `R${dateStr}${random}`;
}

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "未登录" });
  }
  const data = readData();
  const session = data.sessions[token];
  if (!session) {
    return res.status(401).json({ message: "登录已过期" });
  }
  const user = data.users.find((u) => u.id === session.userId);
  if (!user) {
    return res.status(401).json({ message: "用户不存在" });
  }
  req.user = user;
  req.token = token;
  next();
}

function roleMiddleware(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: "无权限执行此操作" });
    }
    next();
  };
}

app.get("/api/health", (_, res) => {
  res.json({ ok: true, message: "物业管理系统运行中" });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: "请输入用户名和密码" });
  }
  const data = readData();
  const user = data.users.find((u) => u.username === username);
  if (!user || !verifyPassword(password, user.password)) {
    return res.status(401).json({ message: "用户名或密码错误" });
  }
  const token = generateToken();
  data.sessions[token] = {
    userId: user.id,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86400000 * 7).toISOString()
  };
  writeData(data);
  const safeUser = { ...user };
  delete safeUser.password;
  res.json({ token, user: safeUser });
});

app.post("/api/auth/logout", authMiddleware, (req, res) => {
  const data = readData();
  delete data.sessions[req.token];
  writeData(data);
  res.json({ message: "已退出登录" });
});

app.get("/api/auth/me", authMiddleware, (req, res) => {
  const safeUser = { ...req.user };
  delete safeUser.password;
  res.json(safeUser);
});

app.get("/api/users", authMiddleware, roleMiddleware(ROLES.ADMIN), (_, res) => {
  const data = readData();
  const users = data.users.map((u) => {
    const safe = { ...u };
    delete safe.password;
    return safe;
  });
  res.json(users);
});

app.post("/api/users", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
  const { username, password, role, name, phone, householdId } = req.body;
  if (!username || !password || !role || !name) {
    return res.status(400).json({ message: "请填写必要信息" });
  }
  const data = readData();
  if (data.users.find((u) => u.username === username)) {
    return res.status(400).json({ message: "用户名已存在" });
  }
  const newUser = {
    id: nextId(data.users),
    username,
    password: hashPassword(password),
    role,
    name,
    phone: phone || "",
    householdId: householdId || null,
    available: role === ROLES.MAINTENANCE
  };
  data.users.push(newUser);
  writeData(data);
  const safeUser = { ...newUser };
  delete safeUser.password;
  res.status(201).json(safeUser);
});

app.patch("/api/users/:id", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const user = data.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ message: "用户不存在" });
  }
  const { name, phone, householdId, available } = req.body;
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (householdId !== undefined) user.householdId = householdId;
  if (available !== undefined && user.role === ROLES.MAINTENANCE) user.available = available;
  writeData(data);
  const safeUser = { ...user };
  delete safeUser.password;
  res.json(safeUser);
});

app.patch("/api/users/:id/password", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
  const id = Number(req.params.id);
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: "密码至少6位" });
  }
  const data = readData();
  const user = data.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ message: "用户不存在" });
  }
  user.password = hashPassword(newPassword);
  writeData(data);
  res.json({ message: "密码已更新" });
});

app.get("/api/maintenance-workers", authMiddleware, (_, res) => {
  const data = readData();
  const workers = data.users
    .filter((u) => u.role === ROLES.MAINTENANCE)
    .map((u) => {
      const safe = { ...u };
      delete safe.password;
      return safe;
    });
  res.json(workers);
});

app.get("/api/households", authMiddleware, (req, res) => {
  const data = readData();
  let households = data.households;
  if (req.user.role === ROLES.OWNER && req.user.householdId) {
    households = households.filter((h) => h.id === req.user.householdId);
  }
  res.json(households);
});

app.post("/api/households", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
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

app.patch("/api/households/:id", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const household = data.households.find((h) => h.id === id);
  if (!household) {
    return res.status(404).json({ message: "住户不存在" });
  }
  const { ownerName, building, room, phone } = req.body;
  if (ownerName !== undefined) household.ownerName = ownerName;
  if (building !== undefined) household.building = building;
  if (room !== undefined) household.room = room;
  if (phone !== undefined) household.phone = phone;
  writeData(data);
  res.json(household);
});

app.get("/api/repairs", authMiddleware, (req, res) => {
  const data = readData();
  let repairs = [...data.repairs];
  
  if (req.user.role === ROLES.OWNER && req.user.householdId) {
    repairs = repairs.filter((r) => r.householdId === req.user.householdId);
  } else if (req.user.role === ROLES.MAINTENANCE) {
    repairs = repairs.filter((r) => r.assignedWorkerId === req.user.id || r.status === "待处理");
  }
  
  const now = new Date();
  repairs.forEach((r) => {
    if (r.status === "处理中" && r.startedAt && r.estimatedHours) {
      const elapsedHours = (now - new Date(r.startedAt)) / (1000 * 60 * 60);
      r.actualHours = Math.round(elapsedHours * 10) / 10;
      r.isOvertime = elapsedHours > r.estimatedHours;
    } else if (r.status === "待处理") {
      const elapsedHours = (now - new Date(r.createdAt)) / (1000 * 60 * 60);
      r.isOverdue = elapsedHours > 24;
    }
  });
  
  res.json(repairs);
});

app.get("/api/repairs/:id", authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const repair = data.repairs.find((r) => r.id === id);
  if (!repair) {
    return res.status(404).json({ message: "报修记录不存在" });
  }
  
  if (req.user.role === ROLES.OWNER && req.user.householdId !== repair.householdId) {
    return res.status(403).json({ message: "无权查看此报修" });
  }
  if (req.user.role === ROLES.MAINTENANCE && repair.assignedWorkerId && repair.assignedWorkerId !== req.user.id) {
    return res.status(403).json({ message: "无权查看此报修" });
  }
  
  res.json(repair);
});

app.post("/api/repairs", authMiddleware, (req, res) => {
  const { householdId, content, priority, images } = req.body;
  
  let actualHouseholdId = householdId;
  if (req.user.role === ROLES.OWNER) {
    actualHouseholdId = req.user.householdId;
  }
  
  if (!actualHouseholdId || !content) {
    return res.status(400).json({ message: "请填写报修内容" });
  }
  
  const data = readData();
  const household = data.households.find((h) => h.id === Number(actualHouseholdId));
  if (!household) {
    return res.status(404).json({ message: "住户不存在" });
  }
  
  const newItem = {
    id: nextId(data.repairs),
    householdId: Number(actualHouseholdId),
    content,
    status: "待处理",
    priority: REPAIR_PRIORITIES.includes(priority) ? priority : "中",
    assignedWorkerId: null,
    images: images || [],
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    estimatedHours: 4,
    overtimeReminded: false,
    notes: ""
  };
  data.repairs.push(newItem);
  writeData(data);
  return res.status(201).json(newItem);
});

app.patch("/api/repairs/:id/assign", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
  const id = Number(req.params.id);
  const { workerId, estimatedHours } = req.body;
  const data = readData();
  const repair = data.repairs.find((r) => r.id === id);
  if (!repair) {
    return res.status(404).json({ message: "报修记录不存在" });
  }
  const worker = data.users.find((u) => u.id === workerId && u.role === ROLES.MAINTENANCE);
  if (!worker) {
    return res.status(404).json({ message: "维修人员不存在" });
  }
  
  repair.assignedWorkerId = workerId;
  if (estimatedHours) repair.estimatedHours = Number(estimatedHours);
  writeData(data);
  res.json(repair);
});

app.patch("/api/repairs/:id/start", authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const repair = data.repairs.find((r) => r.id === id);
  if (!repair) {
    return res.status(404).json({ message: "报修记录不存在" });
  }
  
  if (req.user.role === ROLES.MAINTENANCE) {
    if (repair.assignedWorkerId && repair.assignedWorkerId !== req.user.id) {
      return res.status(403).json({ message: "无权处理此报修" });
    }
    if (!repair.assignedWorkerId) {
      repair.assignedWorkerId = req.user.id;
    }
  }
  
  if (repair.status !== "待处理") {
    return res.status(400).json({ message: "只能处理待处理的报修" });
  }
  
  repair.status = "处理中";
  repair.startedAt = new Date().toISOString();
  writeData(data);
  res.json(repair);
});

app.patch("/api/repairs/:id/complete", authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const { notes } = req.body;
  const data = readData();
  const repair = data.repairs.find((r) => r.id === id);
  if (!repair) {
    return res.status(404).json({ message: "报修记录不存在" });
  }
  
  if (req.user.role === ROLES.MAINTENANCE && repair.assignedWorkerId !== req.user.id) {
    return res.status(403).json({ message: "无权处理此报修" });
  }
  
  if (repair.status !== "处理中") {
    return res.status(400).json({ message: "只能完成处理中的报修" });
  }
  
  repair.status = "已完成";
  repair.completedAt = new Date().toISOString();
  if (notes) repair.notes = notes;
  writeData(data);
  res.json(repair);
});

app.patch("/api/repairs/:id/status", authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  const validStatus = ["待处理", "处理中", "已完成", "已取消"];
  if (!validStatus.includes(status)) {
    return res.status(400).json({ message: "状态非法" });
  }
  const data = readData();
  const target = data.repairs.find((r) => r.id === id);
  if (!target) {
    return res.status(404).json({ message: "报修记录不存在" });
  }
  
  if (req.user.role === ROLES.MAINTENANCE && target.assignedWorkerId && target.assignedWorkerId !== req.user.id) {
    return res.status(403).json({ message: "无权处理此报修" });
  }
  
  if (status === "处理中" && !target.startedAt) {
    target.startedAt = new Date().toISOString();
  }
  if (status === "已完成" && !target.completedAt) {
    target.completedAt = new Date().toISOString();
  }
  
  target.status = status;
  writeData(data);
  return res.json(target);
});

app.get("/api/repairs/overtime/list", authMiddleware, roleMiddleware(ROLES.ADMIN), (_, res) => {
  const data = readData();
  const now = new Date();
  const overtimeRepairs = data.repairs.filter((r) => {
    if (r.status === "处理中" && r.startedAt && r.estimatedHours) {
      const elapsedHours = (now - new Date(r.startedAt)) / (1000 * 60 * 60);
      return elapsedHours > r.estimatedHours;
    }
    if (r.status === "待处理") {
      const elapsedHours = (now - new Date(r.createdAt)) / (1000 * 60 * 60);
      return elapsedHours > 24;
    }
    return false;
  });
  res.json(overtimeRepairs);
});

app.get("/api/fees", authMiddleware, (req, res) => {
  const data = readData();
  let fees = [...data.fees];
  
  if (req.user.role === ROLES.OWNER && req.user.householdId) {
    fees = fees.filter((f) => f.householdId === req.user.householdId);
  }
  
  res.json(fees);
});

app.get("/api/fees/types", (_, res) => {
  res.json(FEE_TYPES);
});

app.post("/api/fees", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const { householdId, type, month, amount } = req.body;
  if (!householdId || !type || !month || Number(amount) <= 0) {
    return res.status(400).json({ message: "请填写正确的费用信息" });
  }
  if (!FEE_TYPES.includes(type)) {
    return res.status(400).json({ message: "费用类型不正确" });
  }
  const data = readData();
  const household = data.households.find((h) => h.id === Number(householdId));
  if (!household) {
    return res.status(404).json({ message: "住户不存在" });
  }
  
  const exists = data.fees.find((f) => 
    f.householdId === Number(householdId) && f.type === type && f.month === month
  );
  if (exists) {
    return res.status(400).json({ message: "该住户当月该类型费用已存在" });
  }
  
  const newItem = {
    id: nextId(data.fees),
    householdId: Number(householdId),
    type,
    month,
    amount: Number(amount),
    paid: false,
    paidAt: null,
    receiptNo: null,
    reminders: 0
  };
  data.fees.push(newItem);
  writeData(data);
  return res.status(201).json(newItem);
});

app.post("/api/fees/batch-generate", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const { month, feeConfigs } = req.body;
  if (!month || !feeConfigs || !Array.isArray(feeConfigs)) {
    return res.status(400).json({ message: "参数错误" });
  }
  
  const data = readData();
  const created = [];
  const errors = [];
  
  data.households.forEach((household) => {
    feeConfigs.forEach((config) => {
      const { type, amount } = config;
      if (!FEE_TYPES.includes(type) || Number(amount) <= 0) return;
      
      const exists = data.fees.find((f) => 
        f.householdId === household.id && f.type === type && f.month === month
      );
      
      if (exists) {
        errors.push(`住户 ${household.ownerName} 的 ${type} 已存在`);
      } else {
        const newItem = {
          id: nextId(data.fees),
          householdId: household.id,
          type,
          month,
          amount: Number(amount),
          paid: false,
          paidAt: null,
          receiptNo: null,
          reminders: 0
        };
        data.fees.push(newItem);
        created.push(newItem);
      }
    });
  });
  
  writeData(data);
  res.json({ created: created.length, errors: errors.length, errorDetails: errors.slice(0, 10) });
});

app.patch("/api/fees/:id/pay", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const target = data.fees.find((f) => f.id === id);
  if (!target) {
    return res.status(404).json({ message: "费用记录不存在" });
  }
  if (target.paid) {
    return res.status(400).json({ message: "该费用已缴费" });
  }
  
  const receiptNo = generateReceiptNo();
  target.paid = true;
  target.paidAt = new Date().toISOString();
  target.receiptNo = receiptNo;
  
  const receipt = {
    id: nextId(data.receipts),
    receiptNo,
    householdId: target.householdId,
    amount: target.amount,
    feeIds: [target.id],
    type: target.type,
    month: target.month,
    paidAt: target.paidAt,
    operatorId: req.user.id
  };
  data.receipts.push(receipt);
  
  writeData(data);
  return res.json({ fee: target, receipt });
});

app.post("/api/fees/batch-pay", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const { feeIds } = req.body;
  if (!Array.isArray(feeIds) || feeIds.length === 0) {
    return res.status(400).json({ message: "请选择要缴费的费用" });
  }
  
  const data = readData();
  const errors = [];
  
  const feesByHousehold = new Map();
  
  feeIds.forEach((id) => {
    const fee = data.fees.find((f) => f.id === Number(id));
    if (!fee) {
      errors.push(`费用ID ${id} 不存在`);
    } else if (fee.paid) {
      errors.push(`费用ID ${id} 已缴费`);
    } else {
      if (!feesByHousehold.has(fee.householdId)) {
        feesByHousehold.set(fee.householdId, []);
      }
      feesByHousehold.get(fee.householdId).push(fee);
    }
  });
  
  let totalPaid = 0;
  
  feesByHousehold.forEach((fees, householdId) => {
    if (fees.length === 0) return;
    
    const receiptNo = generateReceiptNo();
    const totalAmount = fees.reduce((sum, f) => sum + f.amount, 0);
    
    fees.forEach((f) => {
      f.paid = true;
      f.paidAt = new Date().toISOString();
      f.receiptNo = receiptNo;
      totalPaid++;
    });
    
    const receipt = {
      id: nextId(data.receipts),
      receiptNo,
      householdId,
      amount: totalAmount,
      feeIds: fees.map((f) => f.id),
      type: fees.length > 1 ? "合并缴费" : fees[0].type,
      month: fees.map((f) => f.month).filter((m, i, arr) => arr.indexOf(m) === i).join(","),
      paidAt: new Date().toISOString(),
      operatorId: req.user.id
    };
    data.receipts.push(receipt);
  });
  
  writeData(data);
  res.json({ 
    paid: totalPaid, 
    errors: errors.length, 
    errorDetails: errors,
    householdsProcessed: feesByHousehold.size
  });
});

app.post("/api/fees/:id/remind", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const fee = data.fees.find((f) => f.id === id);
  if (!fee) {
    return res.status(404).json({ message: "费用记录不存在" });
  }
  if (fee.paid) {
    return res.status(400).json({ message: "该费用已缴费，无需催缴" });
  }
  fee.reminders = (fee.reminders || 0) + 1;
  writeData(data);
  res.json({ message: "催缴成功", reminders: fee.reminders });
});

app.get("/api/fees/unpaid/list", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const { month } = req.query;
  const data = readData();
  let unpaid = data.fees.filter((f) => !f.paid);
  if (month) {
    unpaid = unpaid.filter((f) => f.month === month);
  }
  res.json(unpaid);
});

app.get("/api/receipts", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const data = readData();
  res.json(data.receipts);
});

app.get("/api/receipts/:id", authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  const data = readData();
  const receipt = data.receipts.find((r) => r.id === id);
  if (!receipt) {
    return res.status(404).json({ message: "收据不存在" });
  }
  
  if (req.user.role === ROLES.OWNER && req.user.householdId !== receipt.householdId) {
    return res.status(403).json({ message: "无权查看此收据" });
  }
  
  const household = data.households.find((h) => h.id === receipt.householdId);
  const operator = data.users.find((u) => u.id === receipt.operatorId);
  
  res.json({
    ...receipt,
    household,
    operator: operator ? { name: operator.name, phone: operator.phone } : null
  });
});

app.get("/api/receipts/by-no/:receiptNo", authMiddleware, (req, res) => {
  const data = readData();
  const receipt = data.receipts.find((r) => r.receiptNo === req.params.receiptNo);
  if (!receipt) {
    return res.status(404).json({ message: "收据不存在" });
  }
  
  if (req.user.role === ROLES.OWNER && req.user.householdId !== receipt.householdId) {
    return res.status(403).json({ message: "无权查看此收据" });
  }
  
  const household = data.households.find((h) => h.id === receipt.householdId);
  const operator = data.users.find((u) => u.id === receipt.operatorId);
  
  res.json({
    ...receipt,
    household,
    operator: operator ? { name: operator.name, phone: operator.phone } : null
  });
});

app.get("/api/statistics/monthly-fees", authMiddleware, roleMiddleware(ROLES.ADMIN, ROLES.FINANCE), (req, res) => {
  const { month } = req.query;
  const data = readData();
  
  let fees = [...data.fees];
  if (month) {
    fees = fees.filter((f) => f.month === month);
  }
  
  const result = {
    total: 0,
    paid: 0,
    unpaid: 0,
    totalAmount: 0,
    paidAmount: 0,
    unpaidAmount: 0,
    byType: {}
  };
  
  fees.forEach((f) => {
    result.total++;
    result.totalAmount += f.amount;
    
    if (f.paid) {
      result.paid++;
      result.paidAmount += f.amount;
    } else {
      result.unpaid++;
      result.unpaidAmount += f.amount;
    }
    
    if (!result.byType[f.type]) {
      result.byType[f.type] = { total: 0, paid: 0, unpaid: 0, totalAmount: 0, paidAmount: 0, unpaidAmount: 0 };
    }
    result.byType[f.type].total++;
    result.byType[f.type].totalAmount += f.amount;
    if (f.paid) {
      result.byType[f.type].paid++;
      result.byType[f.type].paidAmount += f.amount;
    } else {
      result.byType[f.type].unpaid++;
      result.byType[f.type].unpaidAmount += f.amount;
    }
  });
  
  res.json(result);
});

app.get("/api/statistics/repairs", authMiddleware, roleMiddleware(ROLES.ADMIN), (req, res) => {
  const { status, priority } = req.query;
  const data = readData();
  
  let repairs = [...data.repairs];
  if (status) repairs = repairs.filter((r) => r.status === status);
  if (priority) repairs = repairs.filter((r) => r.priority === priority);
  
  const result = {
    total: repairs.length,
    byStatus: { "待处理": 0, "处理中": 0, "已完成": 0, "已取消": 0 },
    byPriority: { "低": 0, "中": 0, "高": 0, "紧急": 0 }
  };
  
  repairs.forEach((r) => {
    if (result.byStatus[r.status] !== undefined) result.byStatus[r.status]++;
    if (result.byPriority[r.priority] !== undefined) result.byPriority[r.priority]++;
  });
  
  res.json(result);
});

app.get("/api/dashboard/stats", authMiddleware, (req, res) => {
  const data = readData();
  const now = new Date();
  
  const stats = {
    households: data.households.length,
    repairs: {
      total: data.repairs.length,
      pending: data.repairs.filter((r) => r.status === "待处理").length,
      inProgress: data.repairs.filter((r) => r.status === "处理中").length,
      completed: data.repairs.filter((r) => r.status === "已完成").length
    },
    fees: {
      total: data.fees.length,
      paid: data.fees.filter((f) => f.paid).length,
      unpaid: data.fees.filter((f) => !f.paid).length,
      paidAmount: data.fees.filter((f) => f.paid).reduce((sum, f) => sum + f.amount, 0),
      unpaidAmount: data.fees.filter((f) => !f.paid).reduce((sum, f) => sum + f.amount, 0)
    },
    overtimeRepairs: data.repairs.filter((r) => {
      if (r.status === "处理中" && r.startedAt && r.estimatedHours) {
        const elapsedHours = (now - new Date(r.startedAt)) / (1000 * 60 * 60);
        return elapsedHours > r.estimatedHours;
      }
      if (r.status === "待处理") {
        const elapsedHours = (now - new Date(r.createdAt)) / (1000 * 60 * 60);
        return elapsedHours > 24;
      }
      return false;
    }).length,
    urgentReminders: data.fees.filter((f) => !f.paid && f.reminders >= 2).length
  };
  
  res.json(stats);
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
