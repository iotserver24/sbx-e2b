# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The interface is bundled into a Linux desktop app, not hosted as a website.

## Product purpose

`sbx` manages Linux virtual machines in the user's E2B account. Its desktop app makes the state of each sandbox visible and exposes the lifecycle and SSH actions that the CLI provides.

## Operating context

The operator chooses a Linux distribution, starts or resumes its machine, and opens an interactive SSH terminal inside the app, or the browser desktop for the GUI flavor. Pausing keeps the filesystem and memory; deleting discards them. The desktop app and CLI use the same E2B credentials, flavor names, and sandbox metadata. A clearly marked local demo lets users explore before connecting an account.
