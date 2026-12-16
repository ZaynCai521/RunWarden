import { seedPolicy } from "../dist/src/policy/paths.js";

const { policyPath, migrated, seeded } = await seedPolicy(new URL("../config/policy.yaml", import.meta.url));
console.log(`${migrated ? "Migrated" : seeded ? "Created" : "Kept"} policy: ${policyPath}`);
