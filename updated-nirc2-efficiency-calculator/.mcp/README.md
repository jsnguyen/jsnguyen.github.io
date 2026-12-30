# NIRC2 efficiency MCP

Run `node server.mjs` over stdio with Node 22.7 or newer and default module detection. Set the client's command to the absolute Node executable and its only argument to the absolute path to this server. Keep the parent calculator files in place. Run `node --test server.test.mjs` here to check the integration.

- `nirc2_minimum_tint` accepts e.g. `{"x":256,"pairs":4}`. Omitting y selects the subc preset (256 × 264 here).
- `nirc2_efficiency` accepts e.g. `{"tint_s":10,"coadds":3,"dithers":5,"repeats":2}` for imaging or `{"tint_s":10,"coadds":3,"dithers":5,"polarimetry":{"cycles":2}}` for polarimetry.

The tools use the website's 200 kHz timing functions. Defaults are full frame, updated Archon timing, CDS, 10 coadds, one position and one imaging frame. Polarimetry replaces repeats with four angles per cycle, one cycle per position and one frame per angle by default. Each angle costs 12.6 s by default, including the first. The server rejects integrations below the modeled minimum. Results are planning estimates. Frame time excludes AO and HWP moves. Elapsed time includes both but excludes acquisition and additional LGS overhead.
