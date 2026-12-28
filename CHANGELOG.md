# Changelog

All notable changes to the EVE Frontend project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> **About EVE**: EVE (Earth Virtual Expert) is an AI-powered Digital Assistant for Earth Observation and Earth Science, developed by Pi School in collaboration with Imperative Space and funded by ESA Φ-lab.

From v0.0.7 onward this file is written by [release-please](https://github.com/googleapis/release-please)
from the pull request titles merged into `main`, so entries are not added by hand. Work that has landed
but is not yet released is visible in the open `chore(main): release ...` pull request, which is also
what cuts the release: merging it commits the version, creates the `vX.Y.Z` tag, publishes the GitHub
Release and promotes staging. Production is promoted from there by an explicit dispatch.

The "Pilot history" section at the bottom predates this repository's version series: no tag was ever
cut for it. The released tags start at `v0.0.1`.

## [1.6.0](https://github.com/eve-esa/frontend/compare/v1.5.0...v1.6.0) (2026-12-28)


### Added

* **citations:** copy a source as BibTeX from the source card ([#265](https://github.com/eve-esa/frontend/issues/265)) ([eb46099](https://github.com/eve-esa/frontend/commit/eb46099214afef25d9ad506d1f31fb2cf12bee0e))
* **citations:** full BibTeX entries from the DOI record ([#269](https://github.com/eve-esa/frontend/issues/269)) ([432796b](https://github.com/eve-esa/frontend/commit/432796be9f19acbd119fad36497e6ad05d616039))
* **settings:** free up space by deleting conversations ([#274](https://github.com/eve-esa/frontend/issues/274)) ([e85ac5f](https://github.com/eve-esa/frontend/commit/e85ac5f682d7b2c9506f8f9938f4389fc14c5ebc))
* show usage per API key in settings ([#262](https://github.com/eve-esa/frontend/issues/262)) ([007ef4d](https://github.com/eve-esa/frontend/commit/007ef4d1a133278644c377937315bc0abae8efa6))
* **toolkits:** add auto mode, skills and subagents to the toolkits page (flag FEATURE_TOOLKITS_BROWSER, prod off) ([#264](https://github.com/eve-esa/frontend/issues/264)) ([388e6e6](https://github.com/eve-esa/frontend/commit/388e6e605adbf886c3e30ea785f717ba08a61822))
* **toolkits:** browse toolkits on a /toolkits page (flag FEATURE_TOOLKITS_BROWSER, prod off) ([#263](https://github.com/eve-esa/frontend/issues/263)) ([e5ac54b](https://github.com/eve-esa/frontend/commit/e5ac54bf307c18b4e492f0162597ad7935266b60))
* **toolkits:** open one Plugins page from the sidebar (flag FEATURE_TOOLKITS_BROWSER, prod off) ([#271](https://github.com/eve-esa/frontend/issues/271)) ([77f589c](https://github.com/eve-esa/frontend/commit/77f589c1cfa42381e43205e73426ce579062c793))
* **usage:** show plan usage as a percentage ([#270](https://github.com/eve-esa/frontend/issues/270)) ([d5791ca](https://github.com/eve-esa/frontend/commit/d5791ca0c1ea0dc25d7b51476422eae42709c798))


### Fixed

* **chat:** send the document wait with the turn so a reload keeps its time ([#272](https://github.com/eve-esa/frontend/issues/272)) ([d50eb15](https://github.com/eve-esa/frontend/commit/d50eb15817e0e1f0d5e3a320399e5e236a2c1168))
* **chat:** show the composer buttons as icons, Control Panel named in a tooltip ([#268](https://github.com/eve-esa/frontend/issues/268)) ([c3818de](https://github.com/eve-esa/frontend/commit/c3818de49c9eecd607d971af626c375787620a2b))

## [1.5.0](https://github.com/eve-esa/frontend/compare/v1.4.0...v1.5.0) (2026-12-18)


### Added

* **chat:** attach documents to a conversation and wait until they are read ([#231](https://github.com/eve-esa/frontend/issues/231)) ([c6a1755](https://github.com/eve-esa/frontend/commit/c6a17551d446f924ff5adcc6742811bc6b2f010b))
* **chat:** grey out models the backend finds down ([#257](https://github.com/eve-esa/frontend/issues/257)) ([3147a42](https://github.com/eve-esa/frontend/commit/3147a420f00546848a3647337a24fd4401e63c9b))
* **chat:** parse documents on attach and show live progress ([#255](https://github.com/eve-esa/frontend/issues/255)) ([dd371e4](https://github.com/eve-esa/frontend/commit/dd371e4ee601ab8f08346a11b5c8d74b06bb0597))
* **chat:** show when an external LLM provider is used ([#258](https://github.com/eve-esa/frontend/issues/258)) ([45fd87b](https://github.com/eve-esa/frontend/commit/45fd87b8e5e368566ba3eef51fcadbc8300a4075))
* **settings:** show the EVE version in Account ([#260](https://github.com/eve-esa/frontend/issues/260)) ([ee864e0](https://github.com/eve-esa/frontend/commit/ee864e0b6c5ab44abd86fd22eb13810fcb5d9e73))


### Fixed

* **chat:** document upload steps, PDF/TXT/MD only, and parser files hidden ([#249](https://github.com/eve-esa/frontend/issues/249)) ([38e3aae](https://github.com/eve-esa/frontend/commit/38e3aaee1b6f9e3c6d2a71c3243bc321998a0849))
* **chat:** show file name on code-styled chips ([#261](https://github.com/eve-esa/frontend/issues/261)) ([8915d76](https://github.com/eve-esa/frontend/commit/8915d768973852779d4416e8991e6d7a5c0d27d4))


### Changed

* **chat:** send every turn to the agentic routes ([#248](https://github.com/eve-esa/frontend/issues/248)) ([1363f82](https://github.com/eve-esa/frontend/commit/1363f82d43579bb8811a15e3280480acd54fb776))

## [1.4.0](https://github.com/eve-esa/frontend/compare/v1.3.2...v1.4.0) (2026-12-01)


### Added

* **chat:** group the model picker into EVE models and your API keys (flag FEATURE_CUSTOM_MODELS, prod off) ([#244](https://github.com/eve-esa/frontend/issues/244)) ([7caf271](https://github.com/eve-esa/frontend/commit/7caf2716a9e392c774234c784dc3cc220099227b))
* **chat:** lead from the model picker to adding your own model (flag FEATURE_CUSTOM_MODELS, prod off) ([#243](https://github.com/eve-esa/frontend/issues/243)) ([21707ed](https://github.com/eve-esa/frontend/commit/21707ed8ae001f034b71f23913ded4a587723e64))
* **chat:** pin the composer at the bottom on phones (flag FEATURE_MOBILE_COMPOSER, prod off) ([#219](https://github.com/eve-esa/frontend/issues/219)) ([83f5e44](https://github.com/eve-esa/frontend/commit/83f5e44170ec89a0a5e2cb0868a0376de2e9afd8))
* **chat:** say which time limit stopped an answer ([#240](https://github.com/eve-esa/frontend/issues/240)) ([95e40fe](https://github.com/eve-esa/frontend/commit/95e40fe3e27f15891ac355aa390ba4ad2e154953))
* **settings:** add a custom model from the provider's model list (flag FEATURE_CUSTOM_MODELS, prod off) ([#245](https://github.com/eve-esa/frontend/issues/245)) ([62e4808](https://github.com/eve-esa/frontend/commit/62e4808f5165f8a14b383444bd5c32925f4bb4f6))
* **settings:** let users add their own toolkit credentials (flag FEATURE_TOOLKIT_CREDENTIALS, prod off) ([#222](https://github.com/eve-esa/frontend/issues/222)) ([03f443a](https://github.com/eve-esa/frontend/commit/03f443aa97879fe886b17db69cc06a3bd35d5cfc))
* **settings:** show toolkit services (flag FEATURE_TOOLKIT_CREDENTIALS, prod off) ([#233](https://github.com/eve-esa/frontend/issues/233)) ([dfc5843](https://github.com/eve-esa/frontend/commit/dfc58436f9a216d2604f0b80649a5d0ed8521bb7))
* show streamed thinking ([#235](https://github.com/eve-esa/frontend/issues/235)) ([89e3bda](https://github.com/eve-esa/frontend/commit/89e3bda33dd8d6ea3e6298affd9b3c4321dcc6f2))
* show when file storage is full (flag FEATURE_STORAGE_QUOTA, prod off) ([1c1ecdc](https://github.com/eve-esa/frontend/commit/1c1ecdc0f04bfcbef1b5dfb31dec787b29475278))
* **toolkits:** link toolkits that take your credentials to Settings (flag FEATURE_TOOLKIT_CREDENTIALS, prod off) ([#225](https://github.com/eve-esa/frontend/issues/225)) ([8bc2e8c](https://github.com/eve-esa/frontend/commit/8bc2e8c4f1508b39e673ab8b883d9beb1b6cf5da))


### Fixed

* **agent-steps:** load the offloaded result in Open full result ([#221](https://github.com/eve-esa/frontend/issues/221)) ([82ebb91](https://github.com/eve-esa/frontend/commit/82ebb917049ddd8fd6eb61ad5449bf4e3e9603b2))
* **chat:** download saved workspace files ([#223](https://github.com/eve-esa/frontend/issues/223)) ([2e8346c](https://github.com/eve-esa/frontend/commit/2e8346c832cefc47198720c4e734b265c09c619b))
* **chat:** expand tool input and split sources ([#227](https://github.com/eve-esa/frontend/issues/227)) ([c8b5827](https://github.com/eve-esa/frontend/commit/c8b5827791f23e672809649acb2098d3d6de258a))
* **chat:** keep the agent steps clock running until the turn ends ([#228](https://github.com/eve-esa/frontend/issues/228)) ([8340089](https://github.com/eve-esa/frontend/commit/8340089e60b41aa1612f0ad54c44b2240c7e20e5))
* **chat:** name the model that answered and why the custom model failed ([#242](https://github.com/eve-esa/frontend/issues/242)) ([3dbb5df](https://github.com/eve-esa/frontend/commit/3dbb5df9b8d89cfa7c2bbe283045e0ddab206f31))
* **chat:** show a turn still running after a reload ([#229](https://github.com/eve-esa/frontend/issues/229)) ([61fa658](https://github.com/eve-esa/frontend/commit/61fa658ee85c13c9f5acf124452888ba6bf4b5ce))
* **citations:** keep the user's own files when their slug is null ([#238](https://github.com/eve-esa/frontend/issues/238)) ([0e40f8b](https://github.com/eve-esa/frontend/commit/0e40f8b2e0127bf6dcd5962849dc7569d1d529f2))
* **toolkits:** one line and one action for credentials in the toolkits panel (flag FEATURE_TOOLKIT_CREDENTIALS, prod off) ([#226](https://github.com/eve-esa/frontend/issues/226)) ([97d6b5d](https://github.com/eve-esa/frontend/commit/97d6b5dba39e1e8492fdd92fdb45393780c1860e))
* **trace:** show the full turn time in the trace panel ([#239](https://github.com/eve-esa/frontend/issues/239)) ([b26ddff](https://github.com/eve-esa/frontend/commit/b26ddffaf856ad054f5195ed9edf2657ae08a74e))

## [1.3.2](https://github.com/eve-esa/frontend/compare/v1.3.1...v1.3.2) (2026-11-20)


### Fixed

* **settings:** treat an empty stored name as unchanged in the profile form ([#216](https://github.com/eve-esa/frontend/issues/216)) ([20d1d6f](https://github.com/eve-esa/frontend/commit/20d1d6f90190d11ec2481d6447c8d08b5def445d)) (flag FEATURE_SETTINGS_PAGE, prod off)

## [1.3.1](https://github.com/eve-esa/frontend/compare/v1.3.0...v1.3.1) (2026-11-20)


### Fixed

* **settings:** keep the saved profile when the refetch reads a stale copy ([#213](https://github.com/eve-esa/frontend/issues/213)) ([494cedc](https://github.com/eve-esa/frontend/commit/494cedc105df2f2216107ffa5b5ae9efc287ce64)) (flag FEATURE_SETTINGS_PAGE, prod off)

## [1.3.0](https://github.com/eve-esa/frontend/compare/v1.2.2...v1.3.0) (2026-11-19)


### Added

* add agentic skills toggle ([#190](https://github.com/eve-esa/frontend/issues/190)) ([b3c364e](https://github.com/eve-esa/frontend/commit/b3c364e67c70a7932309668cacb891ef8a1f4baf))
* **chat:** add sandbox explorer (flag FEATURE_SANDBOX_EXPLORER, prod off) ([#202](https://github.com/eve-esa/frontend/issues/202)) ([fe6c79b](https://github.com/eve-esa/frontend/commit/fe6c79b81844c954b10f98f892f0f6ec6cd16a10))
* **chat:** inline agent steps, Streamdown answers and inline citations ([#199](https://github.com/eve-esa/frontend/issues/199)) ([e838197](https://github.com/eve-esa/frontend/commit/e8381973a56fb441c3ff66f0b0385c1be2acfc88)) (flags FEATURE_AGENT_STEPS, FEATURE_STREAMDOWN, FEATURE_INLINE_CITATIONS, prod off)
* **settings:** settings page (flag FEATURE_SETTINGS_PAGE, prod off) ([#203](https://github.com/eve-esa/frontend/issues/203)) ([e9b0994](https://github.com/eve-esa/frontend/commit/e9b0994cdf59e0101232360a78fd1ba1e05fd286))
* **settings:** start the API keys Quickstart closed and cover the settings flows in e2e ([#204](https://github.com/eve-esa/frontend/issues/204)) ([1344226](https://github.com/eve-esa/frontend/commit/134422646f6da297e0b800de07dd7475a89d0403)) (flag FEATURE_SETTINGS_PAGE, prod off)
* show MCP citation dialog ([#192](https://github.com/eve-esa/frontend/issues/192)) ([21e8bbe](https://github.com/eve-esa/frontend/commit/21e8bbef025173bd718a5f7fc3978ca792f9e750))
* show summarizing wait in chat ([#194](https://github.com/eve-esa/frontend/issues/194)) ([c33cadd](https://github.com/eve-esa/frontend/commit/c33cadda391f2ac37aea892fa72d81334ac0b3f3))
* **theme:** follow the OS theme and add a light theme ([#178](https://github.com/eve-esa/frontend/issues/178)) ([5c386e3](https://github.com/eve-esa/frontend/commit/5c386e3528193d17407e454dd306c2a49045115b)) (flag FEATURE_THEME_SWITCH, prod off)


### Fixed

* **app:** reload once when a deploy removed the page's code ([#210](https://github.com/eve-esa/frontend/issues/210)) ([9d122ef](https://github.com/eve-esa/frontend/commit/9d122ef9f873e72bf45d25a4dcdecd2eadbe2d0b))
* **chat:** count the setup in the saved turn time ([#207](https://github.com/eve-esa/frontend/issues/207)) ([7e476df](https://github.com/eve-esa/frontend/commit/7e476dfbe935a566ad6d5157497652915fdd6f7d))
* **chat:** load images from other hosts only on click ([#197](https://github.com/eve-esa/frontend/issues/197)) ([91c9246](https://github.com/eve-esa/frontend/commit/91c9246ab1ece2c06d61166ff2836a20a343ced1))
* **chat:** make Show more on long messages visible and keyboard reachable ([#179](https://github.com/eve-esa/frontend/issues/179)) ([d42a8e4](https://github.com/eve-esa/frontend/commit/d42a8e4fc71ae31f222932fc6ef8050509a7a9c0))
* **chat:** say no hallucination was found when none was ([#211](https://github.com/eve-esa/frontend/issues/211)) ([0f12dd8](https://github.com/eve-esa/frontend/commit/0f12dd8c3552e7db3c89c7356cddb693d127e540))
* **chat:** space after the step verb and a turn clock that counts from the send ([#206](https://github.com/eve-esa/frontend/issues/206)) ([539dedc](https://github.com/eve-esa/frontend/commit/539dedc37dbc900043d2b4b703a50c863b15b270))
* **chat:** take the saved turn time from the total latency ([#208](https://github.com/eve-esa/frontend/issues/208)) ([ac8b993](https://github.com/eve-esa/frontend/commit/ac8b9936564f11d9428a37d7e8de97ff0b01d7b5))
* **conversations:** explain an incomplete delete and offer a retry ([#198](https://github.com/eve-esa/frontend/issues/198)) ([37d59ca](https://github.com/eve-esa/frontend/commit/37d59cac7725c03ac57b79d916d9f949c03c2f31))
* **deps:** close the zod, follow-redirects and katex advisories ([#188](https://github.com/eve-esa/frontend/issues/188)) ([ce5b6f7](https://github.com/eve-esa/frontend/commit/ce5b6f7c81216a54c604c0c72ba8ce23e38aefe1))
* **settings:** hide the sidebar API keys item when the Settings page is on ([#209](https://github.com/eve-esa/frontend/issues/209)) ([539993f](https://github.com/eve-esa/frontend/commit/539993f6efbfe7bb8249070da26f2ffe8caa8122))
* **settings:** keyboard reach, field labels and a confirm before deleting a custom model ([#196](https://github.com/eve-esa/frontend/issues/196)) ([e8fc113](https://github.com/eve-esa/frontend/commit/e8fc1133af574c0b0920898f2c7f36f1be329a00))
* **sidebar:** show the pointer, not the resize cursor, on the sidebar toggle ([#181](https://github.com/eve-esa/frontend/issues/181)) ([a310c7e](https://github.com/eve-esa/frontend/commit/a310c7ebec35422e285c3bf42bcc94b083810cbb))
* **sidebar:** the logo takes you home ([#180](https://github.com/eve-esa/frontend/issues/180)) ([9951d88](https://github.com/eve-esa/frontend/commit/9951d881cbfcbbceda2981836018095aa5eb2de0))
* **theme:** no resting shadows in light where dark shows none ([#184](https://github.com/eve-esa/frontend/issues/184)) ([80c2a87](https://github.com/eve-esa/frontend/commit/80c2a87fa2066e4f8406216047131d8273dad441))

## [1.2.2](https://github.com/eve-esa/frontend/compare/v1.2.1...v1.2.2) (2026-10-07)


### Fixed

* **collections:** show the upload date of private documents ([#171](https://github.com/eve-esa/frontend/issues/171)) ([acfa909](https://github.com/eve-esa/frontend/commit/acfa90970958fc8cd74fa2f7d9a29b14984fea49))

## [1.2.1](https://github.com/eve-esa/frontend/compare/v1.2.0...v1.2.1) (2026-10-07)


### Fixed

* **auth:** keep the session across tabs and browser restarts ([#167](https://github.com/eve-esa/frontend/issues/167)) ([829747a](https://github.com/eve-esa/frontend/commit/829747a6cbf3dad6f267d4c8bce0fe1653a6453f))
* **chat:** name the MCP server while a tool runs ([#163](https://github.com/eve-esa/frontend/issues/163)) ([fe1de35](https://github.com/eve-esa/frontend/commit/fe1de352925bf5301f7eda04bb9741c4ad6227e0))
* **onboarding:** make the on hold text readable ([#164](https://github.com/eve-esa/frontend/issues/164)) ([ba5c60a](https://github.com/eve-esa/frontend/commit/ba5c60ae13e8c0c3b79272ebf3a1f359e9ec2e05))

## [1.2.0](https://github.com/eve-esa/frontend/compare/v1.1.1...v1.2.0) (2026-10-06)


### Added

* **profile:** pick the country from a list ([#142](https://github.com/eve-esa/frontend/issues/142)) ([ef60c23](https://github.com/eve-esa/frontend/commit/ef60c238a83415d2f653844475c96e01db6334a1))


### Fixed

* **chat:** show the stopped state when Stop lands before the first token ([#145](https://github.com/eve-esa/frontend/issues/145)) ([f9a1e4c](https://github.com/eve-esa/frontend/commit/f9a1e4c0f8bf10ec94ba17ea2836cdea648e6039))
* **chat:** stop reporting a user Stop as an error ([#149](https://github.com/eve-esa/frontend/issues/149)) ([6b6af6a](https://github.com/eve-esa/frontend/commit/6b6af6aab8f120a4edbb308c7ccda01180164514))
* **copy:** drop the em-dash and middle dot separators ([#144](https://github.com/eve-esa/frontend/issues/144)) ([edef28c](https://github.com/eve-esa/frontend/commit/edef28c3da1d9bab4a957d5d2a60424b1770a6a1))
* **onboarding:** keep the tour collection away from the API ([#143](https://github.com/eve-esa/frontend/issues/143)) ([6df4484](https://github.com/eve-esa/frontend/commit/6df448453115ad6bd6b95684068c6c6ab5c23d83))
* **profile:** allow saving when the stored name is empty ([#140](https://github.com/eve-esa/frontend/issues/140)) ([b528281](https://github.com/eve-esa/frontend/commit/b5282815d36c43924788aae4a6b948f6f52339f1))

## [1.1.1](https://github.com/eve-esa/frontend/compare/v1.1.0...v1.1.1) (2026-10-05)


### Fixed

* **api-keys:** clearer delete confirmation ([#138](https://github.com/eve-esa/frontend/issues/138)) ([32e50d9](https://github.com/eve-esa/frontend/commit/32e50d966717e59b580625cee32e3facf9fac2f6))
* **api-keys:** tidy the key dialog and colour the quickstart ([#136](https://github.com/eve-esa/frontend/issues/136)) ([d4b9a34](https://github.com/eve-esa/frontend/commit/d4b9a34f6b3dee7ef0750c576cd5c2b0fa4a45d8))

## [1.1.0](https://github.com/eve-esa/frontend/compare/v1.0.0...v1.1.0) (2026-10-05)


### Added

* **profile:** ask country and institution before the first chat ([#134](https://github.com/eve-esa/frontend/issues/134)) ([634d371](https://github.com/eve-esa/frontend/commit/634d3715d629cee5e2eef9d02f25a15e78f60f92))

## [1.0.0](https://github.com/eve-esa/frontend/compare/v0.0.20...v1.0.0) (2026-10-05)

### Added
- Sign-in through the EVE identity provider; existing accounts keep their password and sign in once more.
- Streamed answers with Stop, keepalives on the stream, partial answer kept after a stop.
- OpenAI-compatible gateway at `/api/v1` with API keys and token budget charging (API key creation closed in prod, `API_KEY_MAX_ACTIVE_PER_USER=0`).
- Operator approval past the sign-up limit, with on hold, approved and welcome mails (`SIGNUP_AUTO_APPROVE_LIMIT`; prod 0 at launch, D16: every sign-up is approved, the gate can be re-armed with one tfvars change).
- Country and institution on the profile (flag FEATURE_PROFILE_FIELDS, prod off).
- Launch invite command for legacy accounts (`send_cohort_invite`, dry run by default).
- A retry notice when the service is busy: past the in-flight cap the backend answers 429 with `Retry-After`.
- Retention for conversation checkpoints (`CHECKPOINT_RETENTION_DAYS`, 30 days).
- Per-user request rate limit on chat, retrieval, uploads, `/api/v1` and MCP tool calls (flag FEATURE_REQUEST_RATE_LIMIT, prod off): 429 `rate_limited` with `Retry-After`, the chat retries once after the countdown.
- Behind flags: agentic chat (flag FEATURE_AGENTIC_CHAT, prod off), toolkits (flag FEATURE_TOOLKITS, prod off), model picker (flag FEATURE_MODEL_PICKER, prod off), custom models (flag FEATURE_CUSTOM_MODELS, prod off), API keys page (flag FEATURE_API_KEYS, prod off), attachments, artifacts, answered-by, bug report, status notices (prod off).
### Changed
- Answers come from an ordered model chain with failover, JSC first; token budgets apply to every chat route and to `/api/v1`.
- Retrieval no longer blocks the server: embeddings, rerank and Qdrant reads are async with a deadline and a provider fallback; the model breaker is shared across workers.
- Sources are grouped by document; the copy mark is sent only for persisted messages; the journal filter left the control panel.
- Deleting a collection that holds documents works on DocumentDB and frees the document slots.
- Copy without the pilot wording, base font follows the browser, About, Contact and Privacy links open their pages.
- Classification filters, My collections and the beta badge are flags (prod on).
### Removed
- Legacy auth endpoints and in-app login pages; `/users/me` no longer returns a password hash.
- `DELETE /artifacts/{id}`: an uploaded artifact is permanent.
- Dead settings, packages and modules (JWT settings, SATCOM Qdrant pair, SiliconFlow, fallback embedding key).

## [0.0.20](https://github.com/eve-esa/frontend/compare/v0.0.19...v0.0.20) (2026-09-24)


### Added

* **api-keys:** keys table and Quickstart ([#103](https://github.com/eve-esa/frontend/issues/103)) ([163b3a0](https://github.com/eve-esa/frontend/commit/163b3a0d5f4126405c0185238dd0a075a97addfd))
* **api-keys:** manage API keys from the sidebar ([#102](https://github.com/eve-esa/frontend/issues/102)) ([becc071](https://github.com/eve-esa/frontend/commit/becc0715ed0199a65729f8a7bda2785831df7f57))
* **api-keys:** set the model in the Quickstart so step 3 runs as pasted ([#105](https://github.com/eve-esa/frontend/issues/105)) ([4296fee](https://github.com/eve-esa/frontend/commit/4296fee3f992fd9eb64e106fbd7cc1ee71f32d36))
* **chat:** readable agent trace panel and a resizable right sidebar ([#108](https://github.com/eve-esa/frontend/issues/108)) ([4852747](https://github.com/eve-esa/frontend/commit/4852747d47507d8f301b698b0c604fc998689279))
* **observability:** browser telemetry with the HyperDX SDK and the Report a bug dialog ([#110](https://github.com/eve-esa/frontend/issues/110)) ([da60a58](https://github.com/eve-esa/frontend/commit/da60a5815d733f55b8a3fade571c90ea1ba0f5b6))


### Fixed

* **chat:** drop duplicate Wiley documents sent without an envelope ([#101](https://github.com/eve-esa/frontend/issues/101)) ([b598c26](https://github.com/eve-esa/frontend/commit/b598c265d05405d7fce48bee42df8b3a9ef9129c))
* **chat:** keep unique Wiley chunks in Sources ([#100](https://github.com/eve-esa/frontend/issues/100)) ([3171a92](https://github.com/eve-esa/frontend/commit/3171a92d60294cc2b12c0466069be69b7b693daa))
* **chat:** say when a trace tool input was not recorded ([#109](https://github.com/eve-esa/frontend/issues/109)) ([8001c98](https://github.com/eve-esa/frontend/commit/8001c98c53e69aa5affb5d1118694a3045757486))
* **chat:** show Wiley eve_retrieval passages in Sources ([#98](https://github.com/eve-esa/frontend/issues/98)) ([3c11757](https://github.com/eve-esa/frontend/commit/3c11757db8612b63044d8f2e11401a1ebf658315))
* **chat:** stopping a generation no longer reloads the page ([#106](https://github.com/eve-esa/frontend/issues/106)) ([193d746](https://github.com/eve-esa/frontend/commit/193d74646ffa0664906708694d462b5375a4ae72))
* **copy:** remove the pilot wording from the welcome, Discover EVE and CO2eq dialogs ([#92](https://github.com/eve-esa/frontend/issues/92)) ([f571f59](https://github.com/eve-esa/frontend/commit/f571f5990bfa6c4218600402af1ad323fa14dfb4))
* **ui:** let the base font size inherit ([#104](https://github.com/eve-esa/frontend/issues/104)) ([9f6a2f4](https://github.com/eve-esa/frontend/commit/9f6a2f40e60ecefe63b5e4b88abcc98065797f85))

## [0.0.19](https://github.com/eve-esa/frontend/compare/v0.0.18...v0.0.19) (2026-09-09)


### Added

* **messages:** always send chat messages to the agentic endpoints ([#93](https://github.com/eve-esa/frontend/issues/93)) ([c1780d5](https://github.com/eve-esa/frontend/commit/c1780d5f7bb1b9ff775d6e908e3321cf3842a761))

## [0.0.18](https://github.com/eve-esa/frontend/compare/v0.0.17...v0.0.18) (2026-09-07)


### Added

* **auth:** on hold wording for the awaiting approval page ([#90](https://github.com/eve-esa/frontend/issues/90)) ([c2fdb11](https://github.com/eve-esa/frontend/commit/c2fdb11cc7a0cd76d277dd7007ebc4364d510c80))

## [0.0.17](https://github.com/eve-esa/frontend/compare/v0.0.16...v0.0.17) (2026-09-07)


### Added

* **flags:** gate the pre-answer status lines behind FEATURE_STREAM_STATUS_NOTICES ([#88](https://github.com/eve-esa/frontend/issues/88)) ([b19af93](https://github.com/eve-esa/frontend/commit/b19af9324ec7ecda46854c808c8dbe1c91e05c60))

## [0.0.16](https://github.com/eve-esa/frontend/compare/v0.0.15...v0.0.16) (2026-09-07)


### Added

* **auth:** show an awaiting approval page for accounts past the signup limit ([#86](https://github.com/eve-esa/frontend/issues/86)) ([f9f8875](https://github.com/eve-esa/frontend/commit/f9f88755b62fb9b00a56972d702ae7af6a457daa))

## [0.0.15](https://github.com/eve-esa/frontend/compare/v0.0.14...v0.0.15) (2026-09-07)


### Fixed

* **auth:** stop a sign-in from racing the sign-out redirect ([#84](https://github.com/eve-esa/frontend/issues/84)) ([3fd0aa5](https://github.com/eve-esa/frontend/commit/3fd0aa51588b43fa0b819bb3f450e3e405f9550f))

## [0.0.14](https://github.com/eve-esa/frontend/compare/v0.0.13...v0.0.14) (2026-09-03)


### Fixed

* **onboarding:** stop showing the welcome dialog twice ([#81](https://github.com/eve-esa/frontend/issues/81)) ([ea7574c](https://github.com/eve-esa/frontend/commit/ea7574c2b2a55a982555c3a14ff2025f60337037))
* **profile:** show the running version and commit again ([#79](https://github.com/eve-esa/frontend/issues/79)) ([269747b](https://github.com/eve-esa/frontend/commit/269747b0e38222e1de7d68260235af35725f2076))

## [0.0.13](https://github.com/eve-esa/frontend/compare/v0.0.12...v0.0.13) (2026-09-03)


### Fixed

* **ui:** stop the page bouncing past the app and showing white ([#77](https://github.com/eve-esa/frontend/issues/77)) ([49894c9](https://github.com/eve-esa/frontend/commit/49894c95bba6540d44f13b8e0a2a7b579fba44bb))

## [0.0.12](https://github.com/eve-esa/frontend/compare/v0.0.11...v0.0.12) (2026-09-02)


### Added

* **flags:** gate the welcome dialog behind FEATURE_WELCOME_DIALOG ([#75](https://github.com/eve-esa/frontend/issues/75)) ([159245e](https://github.com/eve-esa/frontend/commit/159245e46d2c1337be9839252b9bcba9624099f7))

## [0.0.11](https://github.com/eve-esa/frontend/compare/v0.0.10...v0.0.11) (2026-09-02)


### Added

* **flags:** six opening-scope feature flags, and four fixes ([#73](https://github.com/eve-esa/frontend/issues/73)) ([9ded935](https://github.com/eve-esa/frontend/commit/9ded9353479c5e728bbd66c9349e256d6fb7df0f))
* sign in through the identity provider ([#71](https://github.com/eve-esa/frontend/issues/71)) ([4b9f39b](https://github.com/eve-esa/frontend/commit/4b9f39b4ec5cedc45bd23764427a1867cc3f0ecf))


### Fixed

* **chat:** keep the partial answer visible after a stop ([#74](https://github.com/eve-esa/frontend/issues/74)) ([5d98164](https://github.com/eve-esa/frontend/commit/5d98164ebc89d6f64be8f9515c0c5266286cf382))

## [0.0.10](https://github.com/eve-esa/frontend/compare/v0.0.9...v0.0.10) (2026-09-01)


### Fixed

* honour the UI collection selection and settings on agentic retrieval ([#69](https://github.com/eve-esa/frontend/issues/69)) ([f4cf49a](https://github.com/eve-esa/frontend/commit/f4cf49a1efb55dcbaabc8cf121c415bfe9bd60d3))

## [0.0.9](https://github.com/eve-esa/frontend/compare/v0.0.8...v0.0.9) (2026-08-13)


### Fixed

* hallucination copy and streaming flicker ([#66](https://github.com/eve-esa/frontend/issues/66)) ([966fa3b](https://github.com/eve-esa/frontend/commit/966fa3b06248a5a2b245411d526eaba7d83711c1))
* repair the custom models add/edit form ([#64](https://github.com/eve-esa/frontend/issues/64)) ([3cbf4fa](https://github.com/eve-esa/frontend/commit/3cbf4faa6b6056cdfa549519d3d2b69ed357ad81))

## [0.0.8](https://github.com/eve-esa/frontend/compare/v0.0.7...v0.0.8) (2026-08-12)


### Added

* default chat model is the first platform model ([#50](https://github.com/eve-esa/frontend/issues/50)) ([3ddf456](https://github.com/eve-esa/frontend/commit/3ddf4563f27f2cd751ee757dd9bed1de4b193a7c))
* tool activity bar during agentic turns ([#56](https://github.com/eve-esa/frontend/issues/56)) ([d1ba05c](https://github.com/eve-esa/frontend/commit/d1ba05c0f263dfc6115164ee431f18577e07425a))


### Fixed

* **deps:** clear the dependency vulnerabilities and automate updates ([#62](https://github.com/eve-esa/frontend/issues/62)) ([7c27fb3](https://github.com/eve-esa/frontend/commit/7c27fb342d4b77e29146f349dc8a03fb79a3532a))
* failed generations stay retryable and never lock the chat ([#53](https://github.com/eve-esa/frontend/issues/53)) ([2426311](https://github.com/eve-esa/frontend/commit/2426311108b27902da30678963fe7fd633cee347))
* give the lightbox a minimum canvas for tiny images ([#55](https://github.com/eve-esa/frontend/issues/55)) ([f191a38](https://github.com/eve-esa/frontend/commit/f191a38fa4b8fd72e95446490c7b506311b7b854))
* ignore the empty value the model select emits on remount ([#51](https://github.com/eve-esa/frontend/issues/51)) ([5f3946b](https://github.com/eve-esa/frontend/commit/5f3946bb88113e6801c3478f5c5c3ac0e2a82e6c))
* let the user scroll up while the answer streams ([#57](https://github.com/eve-esa/frontend/issues/57)) ([9deeaca](https://github.com/eve-esa/frontend/commit/9deeacae59a54b5b975faa4c60820d4910496064))
* no error toast over a visible partial answer ([#58](https://github.com/eve-esa/frontend/issues/58)) ([8d4dde9](https://github.com/eve-esa/frontend/commit/8d4dde931b76974dc08d57c0eeafdc2b2a51a913))
* reconcile the chat after a stop ([#54](https://github.com/eve-esa/frontend/issues/54)) ([2b602e8](https://github.com/eve-esa/frontend/commit/2b602e846dd85f8431d23b028afe1ca1b7217f63))

## [0.0.7](https://github.com/eve-esa/frontend/compare/v0.0.6...v0.0.7) (2026-08-09)

### Added

* Flags are named for the features they control, and configuration is applied at the release stage instead of being baked into the build ([#40](https://github.com/eve-esa/frontend/pull/40))

### Removed

* The delete control on artifacts. An uploaded file is permanent ([#41](https://github.com/eve-esa/frontend/pull/41))

## Pilot history (2025-09-18, never tagged)

### Added - Initial EVE Frontend Release
- 🌍 **EVE Chat Interface** - Interactive chat system for Earth Observation Virtual Expert
- 🤖 **AI-Powered Conversations** - Real-time communication with EVE's specialized Earth Science LLM
- 📚 **EO Knowledge Access** - User interface for accessing Earth Observation concepts and data guidance

#### Technical Implementation
- ⚛️ React 19 with functional components and hooks
- 📘 TypeScript for static type-safety with strict settings
- ⚡️ Vite for fast development and production builds
- 🎨 Tailwind CSS with class-variance-authority for theming and variants
- 🧩 Radix UI and Shadcn UI primitives for fully-accessible components
- 🔥 TanStack Query (React Query v5) for data-fetching and caching
- ✉️ Authentication & authorization flows (login, reset password)
- 💬 Chat interface with message history, markdown + KaTeX rendering, and source citations
- 🌗 Responsive design supporting mobile to desktop viewports
- 🧪 ESLint configuration with TypeScript strict settings for high code quality
- 📁 Well-organized project structure with clear separation of concerns:
  - `/components` - Reusable UI and domain components
  - `/hooks` - Custom React hooks
  - `/layouts` - Page-level layouts (auth, chat, public)
  - `/pages` - Route components
  - `/services` - API and data-fetching logic with React Query
  - `/utilities` - Helper functions and constants
- 🔐 Comprehensive authentication system with protected routes
- 📱 Mobile-first responsive design
- ♿ Accessibility features using Radix UI primitives
- 🎭 Dark/light theme support foundation
- 📊 Document management and collection features
- 🔍 Real-time search and filtering capabilities
- 📤 File upload functionality with drag-and-drop support
- 🔄 Conversation management with rename and delete operations
- 📋 Feedback system for user interactions
- ⚙️ Settings management with form validation using React Hook Form and Zod
- 🎯 Profile management system
- 📝 Rich text rendering with markdown and mathematical expressions
- 🔗 Source citations and reference tracking
- 💾 Local storage utilities for user preferences
- 📅 Date/time utilities with dayjs integration
- 🎨 Consistent styling with Tailwind CSS utilities
- 📦 Component library with reusable UI primitives:
  - Button with variants
  - Input components
  - Dialog modals
  - Select dropdowns
  - Date pickers
  - Tooltips
  - Skeletons for loading states
- 🚀 Performance optimizations with lazy loading and code splitting
- 🛡️ Type-safe API integration with TypeScript
- 📋 Form handling with validation and error management
- 🔔 Toast notifications with Sonner
- 📊 Infinite loading capabilities for large datasets
- 🖱️ Custom hooks for clipboard, mobile detection, scroll management
- 🛤️ React Router v7 integration with protected routes
- 🎛️ Environment variable management
- 📱 Mobile-responsive navigation and interactions

### Technical Implementation
- **Frontend Framework**: React 19 with TypeScript
- **Build Tool**: Vite with optimized configuration
- **Styling**: Tailwind CSS v4 with custom configuration
- **UI Library**: Radix UI primitives with Shadcn UI components
- **State Management**: TanStack Query for server state, React hooks for local state
- **Routing**: React Router v7 with type-safe routing
- **Form Handling**: React Hook Form with Zod validation
- **Authentication**: Custom auth system with protected routes
- **API Integration**: Axios with React Query for data fetching
- **Code Quality**: ESLint with TypeScript-specific rules
- **Development**: Hot Module Replacement (HMR) with Vite
- **Bundle Optimization**: Code splitting and lazy loading

### Project Structure
```
eve-fe-3/
├── src/
│   ├── components/          # Reusable components
│   │   ├── auth/           # Authentication components
│   │   ├── chat/           # Chat-related components
│   │   ├── profile/        # Profile management
│   │   └── ui/             # Base UI components
│   ├── hooks/              # Custom React hooks
│   ├── layouts/            # Page layouts
│   ├── pages/              # Route components
│   ├── services/           # API and data services
│   ├── utilities/          # Helper functions
│   └── types.ts            # TypeScript definitions
├── public/                 # Static assets
├── LICENSE                 # MIT License
├── README.md              # Project documentation
└── package.json           # Dependencies and scripts
```

### Dependencies
- React 19.1.0 with React DOM
- TypeScript ~5.8.3 for type safety
- Vite 6.3.5 for build tooling
- Tailwind CSS 4.0.0 for styling
- TanStack Query 5.80.7 for data fetching
- React Router DOM 7.6.2 for routing
- React Hook Form 7.58.0 for form handling
- Zod 3.25.67 for schema validation
- Axios 1.10.0 for HTTP requests
- Various Radix UI components for accessibility
- ESLint 9.25.0 with TypeScript support

---

## Version History

### Semantic Versioning

This project follows [Semantic Versioning](https://semver.org/):

- **MAJOR** version when you make incompatible API changes
- **MINOR** version when you add functionality in a backwards compatible manner  
- **PATCH** version when you make backwards compatible bug fixes

### Release Types

- **Major Release** (x.0.0): Breaking changes, major new features
- **Minor Release** (x.y.0): New features, backwards compatible
- **Patch Release** (x.y.z): Bug fixes, security updates

### Links
