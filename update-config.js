// Updates from GitHub (update-worker.js, update.html): the repository the releases are published in (public), and
// the public key their signature is checked with. The private key never leaves the publisher's PC
// (tools/publish.py, C:\Users\<name>\.ooona-cr-makros\signing-key.pem).
self.CR_MAKROS_UPDATE = {
  repo: 'mi-Ka/OOONA_CR_Makros',   // e.g. 'name/OOONA_CR_Makros'; 'OWNER/REPO': updates switched off
  branch: 'main',
  publicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEpHOKsx38nF7cmWcVCFpxktWQRet9tnsTwqAN1wPwllFveipx5c5QKRr7mX8fJMuQ9tbYsSmVv1auXh5YUW/Igg==',
};
