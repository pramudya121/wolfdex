# Project Architecture Rules

- Public write endpoints that handle uploads require short-lived signed wallet authorization and write through the server client; direct browser uploads stay disabled to bind files to their signer.