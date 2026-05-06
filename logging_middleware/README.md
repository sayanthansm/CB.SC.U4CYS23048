# Logging Middleware

Reusable backend logging middleware for the evaluation server.

## Usage

```js
const Log = require("./logger");

Log(
  "backend",
  "info",
  "service",
  "Scheduler generated successfully"
);