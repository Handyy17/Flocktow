import "server-only";
import { randomInt } from "node:crypto";

const letters = "bcdfghjkmnpqrstvwxyz", digits = "23456789";
const pick = (set: string) => set[randomInt(set.length)];

// Easy to read out and to type on a phone: no vowels, l, 0 or 1. Always holds
// every kind of character that Supabase Auth can be configured to require.
export const temporaryPassword = () => "Aaaa-9aaa-9aaa".replace(/[Aa9]/g, slot =>
  slot === "9" ? pick(digits) : slot === "A" ? pick(letters).toUpperCase() : pick(letters));
