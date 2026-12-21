"use client";
import { createAuthClient } from "better-auth/react";

// Talks to /api/auth on the same origin; no secrets here.
export const authClient = createAuthClient();
