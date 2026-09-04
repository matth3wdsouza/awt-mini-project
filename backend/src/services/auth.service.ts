// Business rules for authentication. NEVER reference req or res here.
// Controllers call these functions and translate results into HTTP.

// TODO:
//   register()     - check email not taken, hash pw, create user
//   login()        - verify credentials, issue access + refresh tokens
//   refresh()      - rotate refresh token, check version
//   logout()       - invalidate refresh token
//   getMe()        - fetch current user by id
//   changePassword()- verify current, rehash new, bump refreshTokenVersion

// FIXME: uniform login failure — same message/status for
// "wrong password" and "no such account" (anti-enumeration).
