import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "./db.js";

try {
  const email = process.env.ADMIN_EMAIL.toLowerCase();
  const password = process.env.ADMIN_INITIAL_PASSWORD;

  if (!password || password.length < 16) {
    throw new Error("Strong initial password required");
  }

  const hash = await bcrypt.hash(password, 12);

  await db.query(
    `INSERT INTO users(full_name,email,password_hash,role_code)
     VALUES ($1,$2,$3,'ADMIN')
     ON CONFLICT DO NOTHING`,
    ["Foundation Administrator", email, hash]
  );

  console.log("ADMIN seed completed");
} finally {
  await db.end();
}