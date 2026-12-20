import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { User } from "./models.js";
export function check(condition, status, message) {
  if (!condition)
    throw Object.assign(new Error(message), { status, publicMessage: message });
}
const credentials = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  password: z
    .string()
    .min(10)
    .refine((s) => Buffer.byteLength(s) <= 72, "Maximum 72 password bytes"),
});
const registration = credentials.extend({
  name: z.string().trim().min(1).max(70),
  password: credentials.shape.password.regex(/\S/, "Password cannot be blank"),
});
const sessionClaims = z.strictObject({
  sub: z.string().regex(/^[a-f0-9]{24}$/),
  v: z.number().int().nonnegative(),
  role: z.enum(["Engineer", "Admin"]),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});
const profile = ({ name, email, role, _id }) => ({ name, email, role, _id });
export function auth(router, secret) {
  if (!secret || secret.length < 32)
    throw Error("Set JWT_SECRET to at least 32 random characters");
  const options = {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api",
  };
  router.use(
    ["/login", "/register"],
    rateLimit({
      windowMs: 900000,
      limit: 30,
      message: { error: "Too many attempts. Try later." },
    }),
  );
  for (const register of [true, false])
    router.post(register ? "/register" : "/login", async (req, res) => {
      const { name, email, password } = (
        register ? registration : credentials
      ).parse(req.body);
      const user = register
        ? await User.create({
            name,
            email,
            hash: await bcrypt.hash(password, 12),
          })
        : await User.findOne({ email }).select("+hash");
      check(
        user && (register || (await bcrypt.compare(password, user.hash))),
        401,
        "Invalid credentials",
      );
      res
        .cookie(
          "session",
          jwt.sign({ sub: user.id, v: user.version, role: user.role }, secret, {
            algorithm: "HS256",
            expiresIn: "8h",
          }),
          { ...options, maxAge: 28800000 },
        )
        .status(register ? 201 : 200)
        .json(profile(user));
    });
  router.use(async (req, res, next) => {
    let token;
    try {
      token = sessionClaims.parse(
        jwt.verify(req.cookies.session, secret, { algorithms: ["HS256"] }),
      );
    } catch {
      return res.status(401).json({ error: "Please sign in again" });
    }
    req.user = await User.findOne({
      _id: token.sub,
      version: token.v,
      role: token.role,
    });
    check(req.user, 401, "Session expired");
    next();
  });
  router.get("/me", (req, res) => res.json(profile(req.user)));
  router.post("/logout", async (req, res) => {
    await User.updateOne({ _id: req.user.id }, { $inc: { version: 1 } });
    res.clearCookie("session", options).sendStatus(204);
  });
  router.get("/engineers", async (req, res) =>
    res.json(await User.find({ role: "Engineer" }, "name").sort("name")),
  );
}
