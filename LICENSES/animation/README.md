# Animation libraries

Owner-approved direct additions: Motion and three. lottie-web and Anime.js went in alpha.31: nothing used them. Motion’s three mandatory MIT dependencies are included below; no other direct library was added.

The complete distribution licence texts are in `THIRD-PARTY-NOTICES.txt`. The existing electron-builder `LICENSES` resource mapping ships this directory at `licenses/animation`; no network connection is needed to read it. Renderer imports must be bundled by the existing Vite build, with local animation data/assets. No CDN, remote loader or runtime download is introduced by this dependency-only change.

Three/WebGL use is restricted to approved output transitions and lower thirds. No always-on 3D/WebGL operator code is added. Effect implementation still requires individual owner approval on Claude’s live review page.

| Package       | Exact installed version | Licence | Distribution licence SHA256                                        | Repository                                |
| ------------- | ----------------------- | ------- | ------------------------------------------------------------------ | ----------------------------------------- |
| motion        | 15.0.2                  | MIT     | `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1` | https://github.com/motiondivision/motion  |
| framer-motion | 15.0.2                  | MIT     | `5ff46083b88563822b0560dd6221ab89d2f74bc97a52d4c97a75020fd62c6f32` | https://github.com/motiondivision/motion/ |
| motion-dom    | 15.0.2                  | MIT     | `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1` | https://github.com/motiondivision/motion  |
| motion-utils  | 15.0.0                  | MIT     | `1bf0dc3f7727723e5a032ed12164a47cf92c05204cb1a3485f123c24e2833ed1` | https://github.com/motiondivision/motion  |
| three         | 0.187.0                 | MIT     | `8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc` | https://github.com/mrdoob/three.js        |
