
## TO BE EDITED only by human
Electron based agent harness for coding
- name : `yet-another-ai-harness`

# High level principals
- **Run a separate agent** with fresh context for writing test write to make test unbiased
- Write automation test which verify app as end user

# UI Vision
- left hand side have vertical sidebar, it has 2 icon
    - Chat
        - open chat view
        - Previous chat history and window to display chat
        - Textbox to interact
    - Git
        - Git changes
        - window to show git diff
    - Terminal 
    - Config flag
        - Config to hide or show reasoning in output
        - Should show form in main panel 
        - Config panel group related settings
- Add hot keys for UI 
- user can start new chat, while doing new chat it should ask folder
- Dark and light mode support with default as system one

# NFR
- All actions are auto approved
- Support MCP
- Pluggable, should work with
    - Openrouter
    - Ollama

# Tech stack
- Electron
- [Atom UI](https://atom-ui.com)
- Typescript
- Node
- Playwright

# Coding standards
- method and file names should be verbose to improve readability 
- organize files to make code readable, for example `service`, `web`, `utils`, `common` etc
- functions should be small
- **dont add comments if not needed**
- Dont write unit test
