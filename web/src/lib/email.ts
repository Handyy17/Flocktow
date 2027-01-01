import { z } from "zod";

// Creating an account and signing in must read an address the same way.
export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());
