#!/usr/bin/env node
import { EXIT_ERROR, runCli } from "./runner.js";

runCli(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\n`);
    process.exitCode = EXIT_ERROR;
  });
