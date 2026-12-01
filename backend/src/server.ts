/* Start the Express server on the configured host and port. */

import { app } from "./app.js";
import { env } from "./config/env.js";


// Start the server
app.listen(env.server.port, env.server.host, () => {
    console.log(
        `Server running at http://${env.server.host}:${env.server.port}. Good stuff.`
    );
});