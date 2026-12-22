// Generates a VAPID key pair for Web Push and prints the env lines.
// Run once: npm run vapid:generate — then copy the output into .env.local
// (and into Vercel's environment variables). Never commit the private key.
import * as webpush from "web-push";
import { randomBytes } from "node:crypto";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log(`VAPID_SUBJECT=mailto:you@example.com   # replace with your own email or https URL`);
console.log(`CRON_SECRET=${randomBytes(32).toString("base64url")}`);
