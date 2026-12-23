import jwt from "jsonwebtoken";
import { db, readSession } from "./db.js";

export const protectedAuthentication = Boolean(process.env.EXPECTED_RUNTIME_ROLE);

export async function authenticate(req,res,next) {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({message:"Login required"});
    }

    const payload = jwt.verify(
      header.slice(7),
      process.env.JWT_SECRET,
      {algorithms:["HS256"], issuer:"ghhf-v2"}
    );

    const result = await db.query(
      protectedAuthentication
        ? "SELECT id,full_name,email,role_code FROM ghhf_auth.session_actor($1,$2)"
        : `SELECT u.id,u.full_name,u.email,u.role_code
       FROM users u
       JOIN sessions s ON s.user_id=u.id
       WHERE u.id=$1 AND s.id=$2
       AND u.active=TRUE
       AND s.revoked_at IS NULL
       AND s.expires_at>NOW()`,
      [payload.sub,payload.sid]
    );

    if (!result.rowCount) {
      return res.status(401).json({message:"Invalid session"});
    }

    req.user=result.rows[0];
    req.sessionId=payload.sid;
    if(protectedAuthentication && req.method==='GET' && (req.user.role_code==='ADMIN' ||
       (req.user.role_code==='EMPLOYEE' && /^\/api\/employee\/(?:dashboard\/overview|attendance\/history|tasks(?:\/[^/]+\/history)?|leave\/(?:types|requests)|salary|incentives|documents(?:\/[^/]+\/download)?|id-card\/status)\/?$/.test(req.originalUrl.split('?')[0])))) {
      return readSession.run([req.user.id,payload.sid],next);
    }
    next();
  } catch {
    res.status(401).json({message:"Invalid or expired session"});
  }
}

export function adminOnly(req,res,next) {
  if (req.user.role_code !== "ADMIN") {
    return res.status(403).json({message:"Access denied"});
  }
  next();
}

export function requirePermission(code) {
  return async (req,res,next) => {
    if (req.user.role_code === "ADMIN") return next();

    if (!["SUB_ADMIN","EMPLOYEE"].includes(req.user.role_code)) {
      return res.status(403).json({message:"Access denied"});
    }

    // Sensitive financial permissions require separate qualification.
    if (/^(finance|payment|withdrawal|collection|donation)\./.test(code)) {
      return res.status(403).json({message:"Financial access restricted"});
    }

    const result=await db.query(
      `SELECT 1 FROM user_permissions
       WHERE user_id=$1 AND permission_code=$2`,
      [req.user.id,code]
    );

    if (!result.rowCount) {
      return res.status(403).json({message:"Permission required"});
    }

    next();
  };
}
