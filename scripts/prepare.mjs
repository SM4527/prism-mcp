// Installs the git hooks in a checkout; does nothing when installed from npm.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".git")) execFileSync("git", ["config", "core.hooksPath", ".githooks"]);
