// One list drives both the sidebar and the section ids on the page, so a link can never point nowhere.
export const DOC_NAV = [
  { group: "Start", items: [
    { id: "overview", title: "What RogueLens does" },
    { id: "quick-start", title: "Run it locally" },
    { id: "walkthrough", title: "Demo walkthrough" },
  ] },
  { group: "How it works", items: [
    { id: "lifecycle", title: "One incident, step by step" },
    { id: "detection", title: "Detection" },
    { id: "investigation", title: "Investigation" },
    { id: "approvals", title: "Human approval" },
    { id: "guard", title: "The guard and the freeze" },
    { id: "verification", title: "Replay and recovery checks" },
    { id: "failures", title: "When something fails" },
  ] },
  { group: "Reference", items: [
    { id: "architecture", title: "Architecture" },
    { id: "mcp", title: "MCP servers and tools" },
    { id: "external-api", title: "Guard any agent over HTTP" },
    { id: "console-api", title: "Console API and errors" },
    { id: "data", title: "Data and audit trail" },
    { id: "config", title: "Configuration" },
    { id: "deploy", title: "Deploying" },
    { id: "limits", title: "What is not built" },
  ] },
] as const;
