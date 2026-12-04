import "./load-env";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import {
  db,
  pool,
  users,
  categories,
  categoryRules,
  savingsGoals,
  DEFAULT_NOTIFICATION_PREFS,
  type CategoryType,
  type OwnerType,
} from "./index";

interface SeedCategory {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  defaultOwner: OwnerType;
  sortOrder: number;
}

const DEFAULT_CATEGORIES: SeedCategory[] = [
  { name: "รายได้", type: "INCOME", icon: "Wallet", color: "#10b981", defaultOwner: "SHARED", sortOrder: 1 },
  { name: "ค่าอาหารเข้าบ้าน", type: "EXPENSE", icon: "ShoppingBasket", color: "#f97316", defaultOwner: "SHARED", sortOrder: 2 },
  { name: "ค่าอาหารผัว", type: "EXPENSE", icon: "Utensils", color: "#3b82f6", defaultOwner: "BOGIE", sortOrder: 3 },
  { name: "ค่าอาหารเมีย", type: "EXPENSE", icon: "Coffee", color: "#ec4899", defaultOwner: "KWANG", sortOrder: 4 },
  { name: "ค่ากินข้าวนอกบ้าน", type: "EXPENSE", icon: "UtensilsCrossed", color: "#f59e0b", defaultOwner: "SHARED", sortOrder: 5 },
  { name: "ค่าของใช้", type: "EXPENSE", icon: "Package", color: "#8b5cf6", defaultOwner: "SHARED", sortOrder: 6 },
  { name: "ค่ายา/การรักษา", type: "EXPENSE", icon: "HeartPulse", color: "#ef4444", defaultOwner: "SHARED", sortOrder: 7 },
  { name: "ค่าน้ำมัน", type: "EXPENSE", icon: "Fuel", color: "#64748b", defaultOwner: "SHARED", sortOrder: 8 },
  { name: "ค่าเดินทาง", type: "EXPENSE", icon: "Car", color: "#06b6d4", defaultOwner: "SHARED", sortOrder: 9 },
  { name: "ค่าไฟ", type: "EXPENSE", icon: "Zap", color: "#eab308", defaultOwner: "SHARED", sortOrder: 10 },
  { name: "ค่าน้ำ", type: "EXPENSE", icon: "Droplets", color: "#0ea5e9", defaultOwner: "SHARED", sortOrder: 11 },
  { name: "ค่าที่อยู่", type: "EXPENSE", icon: "Home", color: "#6366f1", defaultOwner: "SHARED", sortOrder: 12 },
  { name: "ค่ามือถือ", type: "EXPENSE", icon: "Smartphone", color: "#14b8a6", defaultOwner: "SHARED", sortOrder: 13 },
  { name: "ค่าเน็ต/Wifi", type: "EXPENSE", icon: "Wifi", color: "#2563eb", defaultOwner: "SHARED", sortOrder: 14 },
  { name: "ค่าเที่ยว", type: "EXPENSE", icon: "Plane", color: "#d946ef", defaultOwner: "SHARED", sortOrder: 15 },
  { name: "ค่าเครื่องมือ/AI", type: "EXPENSE", icon: "Cpu", color: "#7c3aed", defaultOwner: "BOGIE", sortOrder: 16 },
  { name: "ค่าใช้จ่ายจากบริษัท", type: "REIMBURSABLE", icon: "Briefcase", color: "#0f766e", defaultOwner: "BOGIE", sortOrder: 17 },
  { name: "ค่าใช้จ่ายอื่นๆ", type: "EXPENSE", icon: "MoreHorizontal", color: "#94a3b8", defaultOwner: "SHARED", sortOrder: 18 },
];

const DEFAULT_KEYWORD_RULES: Array<{
  keyword: string;
  categoryName: string;
  suggestedOwner?: OwnerType;
  priority: number;
}> = [
  { keyword: "เงินเดือน", categoryName: "รายได้", priority: 10 },
  { keyword: "โบนัส", categoryName: "รายได้", priority: 10 },
  { keyword: "ค่าไฟ", categoryName: "ค่าไฟ", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "การไฟฟ้า", categoryName: "ค่าไฟ", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "ค่าน้ำประปา", categoryName: "ค่าน้ำ", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "ประปา", categoryName: "ค่าน้ำ", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "ค่าห้อง", categoryName: "ค่าที่อยู่", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "ค่าเช่า", categoryName: "ค่าที่อยู่", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "คอนโด", categoryName: "ค่าที่อยู่", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "น้ำมัน", categoryName: "ค่าน้ำมัน", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "ptt", categoryName: "ค่าน้ำมัน", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "บางจาก", categoryName: "ค่าน้ำมัน", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "ทางด่วน", categoryName: "ค่าเดินทาง", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "bts", categoryName: "ค่าเดินทาง", priority: 30 },
  { keyword: "mrt", categoryName: "ค่าเดินทาง", priority: 30 },
  { keyword: "grab", categoryName: "ค่าเดินทาง", priority: 35 },
  { keyword: "เน็ต", categoryName: "ค่าเน็ต/Wifi", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "wifi", categoryName: "ค่าเน็ต/Wifi", suggestedOwner: "SHARED", priority: 25 },
  { keyword: "ais", categoryName: "ค่ามือถือ", priority: 30 },
  { keyword: "true", categoryName: "ค่ามือถือ", priority: 35 },
  { keyword: "dtac", categoryName: "ค่ามือถือ", priority: 30 },
  { keyword: "chatgpt", categoryName: "ค่าเครื่องมือ/AI", suggestedOwner: "BOGIE", priority: 20 },
  { keyword: "claude", categoryName: "ค่าเครื่องมือ/AI", suggestedOwner: "BOGIE", priority: 20 },
  { keyword: "cursor", categoryName: "ค่าเครื่องมือ/AI", suggestedOwner: "BOGIE", priority: 20 },
  { keyword: "openai", categoryName: "ค่าเครื่องมือ/AI", suggestedOwner: "BOGIE", priority: 20 },
  { keyword: "บริษัท", categoryName: "ค่าใช้จ่ายจากบริษัท", priority: 15 },
  { keyword: "เบิกบริษัท", categoryName: "ค่าใช้จ่ายจากบริษัท", priority: 10 },
  { keyword: "ร้านยา", categoryName: "ค่ายา/การรักษา", priority: 20 },
  { keyword: "โรงพยาบาล", categoryName: "ค่ายา/การรักษา", priority: 20 },
  { keyword: "คลินิก", categoryName: "ค่ายา/การรักษา", priority: 20 },
  { keyword: "เข้าบ้าน", categoryName: "ค่าอาหารเข้าบ้าน", suggestedOwner: "SHARED", priority: 20 },
  { keyword: "makro", categoryName: "ค่าอาหารเข้าบ้าน", suggestedOwner: "SHARED", priority: 30 },
  { keyword: "lotus", categoryName: "ค่าของใช้", suggestedOwner: "SHARED", priority: 35 },
  { keyword: "big c", categoryName: "ค่าของใช้", suggestedOwner: "SHARED", priority: 35 },
  { keyword: "7-eleven", categoryName: "ค่าของใช้", priority: 40 },
];

async function seed() {
  console.log("Seeding Money History database...");

  // 1. Seed 2 Household Users (idempotent)
  const bogiePassword = process.env.SEED_BOGIE_PASSWORD ?? "bogie1234";
  const kwangPassword = process.env.SEED_KWANG_PASSWORD ?? "kwang1234";

  const seedUsers = [
    {
      username: "bogie",
      displayName: "โบกี้",
      ownerCode: "BOGIE" as const,
      passwordHash: await bcrypt.hash(bogiePassword, 12),
      role: "ADMIN" as const,
      notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
    },
    {
      username: "kwang",
      displayName: "กวาง",
      ownerCode: "KWANG" as const,
      passwordHash: await bcrypt.hash(kwangPassword, 12),
      role: "MEMBER" as const,
      notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
    },
  ];

  for (const u of seedUsers) {
    await db
      .insert(users)
      .values(u)
      .onConflictDoNothing({ target: users.username });
  }
  console.log("✓ Seeded household users: โบกี้ (bogie) & กวาง (kwang)");

  // 2. Seed 18 Default Categories (idempotent)
  for (const cat of DEFAULT_CATEGORIES) {
    await db
      .insert(categories)
      .values(cat)
      .onConflictDoNothing({ target: categories.name });
  }
  console.log(`✓ Seeded ${DEFAULT_CATEGORIES.length} default categories`);

  // 3. Seed Keyword Rules (only if empty so user edits are preserved)
  const existingRules = await db.select().from(categoryRules).limit(1);
  if (existingRules.length === 0) {
    const allCats = await db.select().from(categories);
    const catByName = new Map(allCats.map((c) => [c.name, c.id]));

    const rulesToInsert = DEFAULT_KEYWORD_RULES.flatMap((r) => {
      const categoryId = catByName.get(r.categoryName);
      if (!categoryId) return [];
      return [
        {
          keyword: r.keyword,
          matchField: "ANY" as const,
          categoryId,
          suggestedOwner: r.suggestedOwner ?? null,
          priority: r.priority,
          isActive: true,
        },
      ];
    });

    if (rulesToInsert.length > 0) {
      await db.insert(categoryRules).values(rulesToInsert);
      console.log(`✓ Seeded ${rulesToInsert.length} default keyword rules`);
    }
  } else {
    console.log("• Keyword rules already exist, skipping");
  }

  // 4. Seed Default Dime Savings Goals (idempotent)
  const defaultGoals = [
    {
      name: "เงินออมหลัก (Dime)",
      icon: "PiggyBank",
      color: "#0ea5e9",
      targetAmount: "100000.00",
      defaultMonthlyTarget: "10000.00",
      isPrimary: true,
    },
    {
      name: "เงินฉุกเฉิน",
      icon: "ShieldCheck",
      color: "#10b981",
      targetAmount: "100000.00",
      defaultMonthlyTarget: "0.00",
      isPrimary: false,
    },
    {
      name: "ทริปท่องเที่ยว",
      icon: "Plane",
      color: "#d946ef",
      targetAmount: "30000.00",
      defaultMonthlyTarget: "0.00",
      isPrimary: false,
    },
  ];

  for (const goal of defaultGoals) {
    const existing = await db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.name, goal.name))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(savingsGoals).values(goal);
    }
  }
  console.log("✓ Seeded default Dime savings goals");

  await pool.end();
  console.log("Seed complete!");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
