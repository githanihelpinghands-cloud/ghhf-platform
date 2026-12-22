export function includeQaFixtures(req) {
  return req.user.role_code === "ADMIN" && req.query.includeFixtures === "true";
}
