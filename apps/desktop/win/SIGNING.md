This Windows test build is unsigned. SmartScreen will say unknown publisher.
Microsoft Store MSIX signing is free. Source: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options
Azure Artifact Signing Basic is $9.99 a month. Source: https://azure.microsoft.com/en-us/pricing/details/artifact-signing/
An OV certificate is typically $150–300 a year. Same Microsoft page as the Store line.
An EV certificate is $400 or more a year. Same Microsoft page. EV no longer skips SmartScreen.
After a certificate exists, sign with electron-builder 26 and turn verifyUpdateCodeSignature back on.
This agent does not buy a certificate and does not publish a release.
