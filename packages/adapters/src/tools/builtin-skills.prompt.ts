import { buildSkillMd } from "@rakazo/core";

const RAKAZO_DOCS: ReadonlyArray<readonly [topics: string, url: string]> = [
  ["Getting started, first bot, what Rakazo does", "https://github.com/myaiagenticos-stack/nestra/docs.md"],
  [
    "Creating bots, chatting, bot settings, sidebar, search",
    "https://github.com/myaiagenticos-stack/nestra/docs/bots-and-chats.md",
  ],
  [
    "Importing an OpenClaw, Hermes, Grok Bot or ChatGPT agent",
    "https://github.com/myaiagenticos-stack/nestra/docs/import-an-agent.md",
  ],
  [
    "Connecting apps and integrations (Gmail, GitHub, MCP tools)",
    "https://github.com/myaiagenticos-stack/nestra/docs/integrations.md",
  ],
  ["Slack, Telegram, WhatsApp and other chat apps", "https://github.com/myaiagenticos-stack/nestra/docs/messaging-apps.md"],
  ["Routines, schedules and triggers", "https://github.com/myaiagenticos-stack/nestra/docs/routines.md"],
  ["The bot's computer, files, using your own computer", "https://github.com/myaiagenticos-stack/nestra/docs/computer.md"],
  ["Memory", "https://github.com/myaiagenticos-stack/nestra/docs/memory.md"],
  ["Skills", "https://github.com/myaiagenticos-stack/nestra/docs/skills.md"],
  ["Approvals, Allow and Block lists", "https://github.com/myaiagenticos-stack/nestra/docs/approvals.md"],
  ["Group chats, bots working together, subagents", "https://github.com/myaiagenticos-stack/nestra/docs/groups.md"],
  ["Voice, calls, spoken replies", "https://github.com/myaiagenticos-stack/nestra/docs/voice-and-calls.md"],
  ["Models, providers, API keys, fallbacks, usage", "https://github.com/myaiagenticos-stack/nestra/docs/models.md"],
  ["Spaces", "https://github.com/myaiagenticos-stack/nestra/docs/spaces.md"],
  ["Saved credentials and website logins", "https://github.com/myaiagenticos-stack/nestra/docs/bot-secrets.md"],
  [
    "Account, preferences, data export, credits, plans, billing",
    "https://github.com/myaiagenticos-stack/nestra/docs/account.md",
  ],
  ["Desktop app", "https://github.com/myaiagenticos-stack/nestra/docs/desktop-app.md"],
  ["Mobile app", "https://github.com/myaiagenticos-stack/nestra/docs/mobile-app.md"],
  ["Bots that create and manage bots", "https://github.com/myaiagenticos-stack/nestra/docs/fleet-management.md"],
  ["Building a plugin", "https://github.com/myaiagenticos-stack/nestra/docs/build-a-plugin.md"],
  [
    "Self-hosted computer providers and dev sandboxes",
    "https://github.com/myaiagenticos-stack/nestra/docs/self-host-sandbox-providers.md",
  ],
  ["Self-hosting", "https://github.com/myaiagenticos-stack/nestra/docs/self-host.md"],
  ["Self-hosted server configuration", "https://github.com/myaiagenticos-stack/nestra/docs/self-host-configuration.md"],
  ["Release notes, what changed in each version", "https://github.com/myaiagenticos-stack/nestra/changelog.md"],
];

/** Fixed URLs, so fetching one can't carry anything out of a run. */
export const RAKAZO_DOCS_URLS = RAKAZO_DOCS.map(([, url]) => url);

/**
 * Built-in Agent Skills (SKILL.md recipes) available to every user.
 * Only generic how-tos; no account-specific content.
 * Descriptions show in the / picker (truncated at 72) and inject every turn in the skills catalog.
 */
const SKILLS: Array<{ name: string; description: string; body: string }> = [
  {
    name: "Grill Me",
    description: "Interview me relentlessly about a plan or design until we align.",
    body: `Interview the user relentlessly about every aspect of their plan or design until you reach a shared understanding. Walk down each branch of the decision tree, resolving dependencies between decisions one by one. For each question, provide your recommended answer.

Ask one question at a time.

If a question can be answered by exploring the codebase or available context, explore it instead of asking.`,
  },
  {
    name: "Rakazo",
    description: "What Rakazo is and how to use it: chat apps, computers, billing, hosting",
    body: `Answer questions about Rakazo itself from its docs. Fetch the matching page with web_fetch before answering, then answer briefly in your own words and link the page. If fetching fails or is unavailable, use only this index and currentRun and link the page. Never invent menus, buttons, or steps the page doesn't show. Account-specific facts (credit balance, plan, usage) aren't in the docs: point to the screen that shows them.

${RAKAZO_DOCS.map(([topics, url]) => `- ${topics}: ${url}`).join("\n")}

Check currentRun and find_tool. Verify menus before suggesting them. Supported providers may be unconfigured. A working computer can lack dev sandboxes.

In the release notes, entries under Unreleased are not in a release yet, and a self-hosted server may run an older release than the newest one listed.

Rakazo is open source; its code is at github.com/myaiagenticos-stack/nestra.`,
  },
];

export const BUILTIN_AGENT_SKILLS: Array<{
  name: string;
  description: string;
  content: string;
}> = SKILLS.map(({ name, description, body }) => ({
  name,
  description,
  content: buildSkillMd({ name, description, body }),
}));
