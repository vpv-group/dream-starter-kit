import { defineModule } from "@acme/mod-kit";

/**
 * AI Chat — persisted assistant threads. The streaming endpoint is served by
 * the module dispatcher (POST /api/mod/chat/stream — authed +
 * rate-limited); the model id stays centralized in @acme/config (golden rule
 * #5) while the system prompt + history window are runtime-tunable from the
 * admin settings screen (§1.7).
 */
export default defineModule({
  slug: "chat",
  name: "AI Chat",
  version: "1.8.14",
  kitCompat: ">=2.13.0 <3",
  description: "AI assistant with persisted chat threads.",
  nav: {
    web: [
      { title: "Chat", href: "/a/chat", icon: "IconMessageCircle", order: 20 },
    ],
    native: [
      { title: "Chat", href: "/a/chat", icon: "IconMessageCircle", order: 20 },
    ],
  },
  routes: {
    web: [
      { path: "", component: "ChatListPage" },
      { path: "[threadId]", component: "ChatThreadPage" },
    ],
    native: [
      { path: "", component: "ChatListScreen" },
      { path: "[threadId]", component: "ChatThreadScreen" },
    ],
  },
  // Camera, photo and microphone permissions (app.plugin.js).
  native: { plugin: true },
  dashboard: {
    member: [
      {
        id: "main",
        title: "AI Chat",
        description: "Your chats with the assistant; wide shows the latest.",
        web: "ChatWidget",
        native: "ChatWidget",
        sizes: ["1x1", "2x1"],
        default: { order: 30 },
      },
    ],
  },
  // /admin: an alert and a setup step while no AI Gateway key is set, and
  // the week's conversations on Home (src/admin-server).
  admin: {
    // Help panels, the knowledge index and the paywall numbers on the module
    // page (src/admin, placed with modAdminComponent in the settings tabs).
    components: true,
    attention: true,
    setupSteps: true,
    home: {
      stats: [
        { id: "conversations", label: "Chat Conversations" },
        // On AI Chat's own page (W21), and in Home's Add Widget list.
        { id: "messages", label: "Messages This Week", home: false },
        { id: "skills", label: "Skills", home: false },
        { id: "channel-contacts", label: "Channel Contacts", home: false },
      ],
      card: true,
    },
    // The admin assistant: a panel docked beside /admin (header button,
    // ⌘/Ctrl + I) and a composer on Home. It uses the kit's MCP tools as the
    // signed-in staff member; every change waits for Confirm (src/admin/
    // assistant, POST /assistant).
    assistant: { component: "Assistant", composer: "AssistantComposer" },
    // /admin/connections: voice input's OpenAI key, checked with OpenAI
    // (src/admin-server/connections.ts). Not required: chat works without it.
    connections: [
      {
        id: "transcription",
        name: "OpenAI (Voice Input)",
        category: "ai",
        required: false,
        uses: "Voice input in AI Chat (speech to text)",
        envVars: ["OPENAI_API_KEY"],
        check: true,
        docs: "https://platform.openai.com/docs/guides/speech-to-text",
      },
    ],
  },
  server: {
    routes: true,
    // `services`: the channel framework + generateChatText for connectors
    // that reach chat at runtime (getModServices("chat")).
    services: true,
    // GET /cron/index — the knowledge indexer (cron secret), every 5 minutes.
    publicRoutes: true,
  },
  database: {
    tables: [
      "mod_chat_threads",
      "mod_chat_messages",
      "mod_chat_documents",
      "mod_chat_suggestions",
      "mod_chat_votes",
      "mod_chat_channel_contacts",
      // Created in 004, dropped in 005 (threads unified into mod_chat_threads);
      // still declared so the migration DDL passes the table-ownership lint.
      "mod_chat_channel_threads",
      "mod_chat_processed_inbound",
      "mod_chat_outbound_counters",
      "mod_chat_content_chunks",
      "mod_chat_paywall_events",
      "mod_chat_channel_codes",
      "mod_chat_pending_tool_calls",
    ],
  },
  cms: {
    collections: ["mod-chat-skills"],
    hasSettings: true,
    hasMigrations: true,
    hasSeed: true,
  },
});
