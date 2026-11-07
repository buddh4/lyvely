# Website

This website is built using [Docusaurus 3](https://docusaurus.io/), a modern static website generator.

The site is standalone: it does not depend on any other `@lyvely/*` package, so nothing needs to be built first. It is part of the `next` workspace, so install from `next` and use `pnpm dev:docs` there, or the commands below from this folder.

### Installation

```
$ pnpm install
```

### Local Development

```
$ pnpm start
```

This command starts a local development server on port 3001 and opens up a browser window. Most changes are reflected live without having to restart the server.

### Build

```
$ pnpm build
```

This command generates static content into the `build` directory and can be served using any static contents hosting service.

### Deployment

Using SSH:

```
$ USE_SSH=true pnpm run deploy
```

Not using SSH:

```
$ GIT_USER=<Your GitHub username> pnpm run deploy
```

If you are using GitHub pages for hosting, this command is a convenient way to build the website and push to the `gh-pages` branch.
