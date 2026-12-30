// Asks for a password and prints the two environment variables the server needs.
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline/promises";

const rl = createInterface({ input: process.stdin, output: process.stderr });
const password = (await rl.question("Kies een wachtwoord (minimaal 12 tekens): ")).trim();
rl.close();
if (password.length < 12) {
  console.error("Dit wachtwoord is te kort. Gebruik minimaal 12 tekens, bijvoorbeeld vier losse woorden.");
  process.exit(1);
}
const [N, r, p] = [32768, 8, 1];
const salt = randomBytes(16);
const hash = scryptSync(password.normalize("NFKC"), salt, 32, { N, r, p, maxmem: 128 * 1024 * 1024 });
console.error("\nZet deze twee regels in .env, of als environment variables in Netlify:\n");
console.log(`ORBIT_PASSWORD_HASH=scrypt:${N}:${r}:${p}:${salt.toString("base64url")}:${hash.toString("base64url")}`);
console.log(`ORBIT_SESSION_SECRET=${randomBytes(32).toString("base64url")}`);
