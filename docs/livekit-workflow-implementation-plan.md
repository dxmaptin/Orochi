# LiveKit Workflow Implementation Plan

## Overview

This document outlines the complete architecture for implementing a Vapi-like workflow system using LiveKit Agents as the voice runtime, while maintaining the visual workflow builder UI we've already created.

## Architecture Layers

```
┌─────────────────────────────────────────────────────────────┐
│                    Visual Workflow Builder                   │
│         (Already Built - WorkflowCanvas.tsx)                 │
│  - Node editing (Conversation, API, Transfer, etc.)         │
│  - Edge conditions (AI, Logic)                               │
│  - Variable extraction plans                                 │
│  - Export/Import JSON                                        │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       │ Workflow JSON
                       ▼
┌─────────────────────────────────────────────────────────────┐
│                  Workflow Executor Engine                    │
│                  (To Be Implemented)                         │
│  - Interprets workflow JSON                                  │
│  - Manages state (current node, variables)                   │
│  - Evaluates edge conditions                                 │
│  - Orchestrates node execution                               │
│  - Emits progress events                                     │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       │ Commands (speak, listen, extract, etc.)
                       ▼
┌─────────────────────────────────────────────────────────────┐
│                   LiveKit Voice Layer                        │
│                  (To Be Implemented)                         │
│  - STT (speech to text)                                      │
│  - LLM (with structured outputs)                             │
│  - TTS (text to speech)                                      │
│  - Function calling                                          │
│  - Real-time audio streaming                                │
└─────────────────────────────────────────────────────────────┘
```

## Core Components

### 1. Workflow Executor Engine

**Purpose:** Interprets workflow JSON and ensures consistent execution

**Responsibilities:**
- Load workflow JSON
- Track current node and execution state
- Execute nodes in order based on edges
- Evaluate conditional routing (AI and Logic conditions)
- Force variable extraction when required
- Store extracted variables
- Emit real-time events for UI updates

**State Management:**
```typescript
interface ExecutionState {
  workflowId: string;
  currentNodeId: string;
  visitedNodes: string[];
  variables: Record<string, any>;
  conversationHistory: Message[];
  status: 'idle' | 'running' | 'paused' | 'completed' | 'error';
  startedAt: Date;
  completedAt?: Date;
}
```

**Key Methods:**
- `start()` - Begin workflow execution
- `pause()` - Pause execution (mid-call hold)
- `resume()` - Resume execution
- `executeNode(nodeId)` - Execute specific node
- `evaluateCondition(edge)` - Determine next node
- `forceExtractVariable(config)` - Ensure variable collected
- `getState()` - Return current execution state

### 2. LiveKit Voice Layer

**Purpose:** Handle all voice interactions using LiveKit Agents

**Components:**

#### a. Agent Manager
Manages LiveKit MultimodalAgent lifecycle

```typescript
interface AgentConfig {
  systemPrompt: string;
  tools: Tool[];
  model: ModelConfig;
  voice: VoiceConfig;
  transcriber: TranscriberConfig;
}
```

#### b. Structured Output Handler
Forces type-safe variable extraction using Zod schemas

```typescript
interface ExtractionConfig {
  variableName: string;
  type: 'string' | 'number' | 'boolean' | 'object';
  enum?: string[];
  description?: string;
  required: boolean;
}
```

#### c. Function Call Manager
Creates and manages LiveKit tools dynamically

```typescript
interface ToolDefinition {
  name: string;
  description: string;
  parameters: ZodSchema;
  execute: (params: any, ctx: any) => Promise<any>;
}
```

## Node Type Implementation

### Conversation Node

**Workflow JSON:**
```json
{
  "id": "start",
  "type": "conversation",
  "name": "Initial Contact",
  "systemPrompt": "You are Riley, appointment scheduler...",
  "firstMessage": "Thank you for calling. Are you new or existing patient?",
  "extractVariables": [
    {
      "variableName": "customer_type",
      "type": "string",
      "enum": ["new", "existing"],
      "prompt": "Whether patient is new or existing"
    }
  ],
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "check_availability",
        "description": "Check appointment availability",
        "parameters": { /* schema */ }
      }
    }
  ],
  "model": {
    "provider": "openai",
    "model": "gpt-4"
  },
  "voice": {
    "provider": "elevenlabs",
    "voiceId": "riley-voice-id"
  }
}
```

**Execution Flow:**

1. **Initialize Agent**
   - Update system prompt from node config
   - Override model/voice if specified in node
   - Create tools based on node.tools

2. **Speak First Message**
   - Interpolate variables: `{{variableName}}` → actual value
   - Use LiveKit TTS to speak

3. **Force Variable Extraction** (if extractVariables present)
   - For each variable in extractVariables:
     - Create focused extraction tool with Zod schema
     - Add to agent's tools
     - Monitor conversation
     - When user speaks, LLM processes with structured output
     - Validate result against schema
     - Retry up to 3 times if invalid
     - Store in execution state

4. **Tool Access**
   - Tools defined in node are available to LLM
   - LLM can call them during conversation
   - Results stored in context

5. **Determine Next Node**
   - When all required variables collected
   - Or when handoff tool called
   - Evaluate outgoing edges

**LiveKit Implementation:**

```typescript
// Create agent for this node
const agent = new MultimodalAgent({
  instructions: node.systemPrompt,
});

// Speak first message
await agent.say(interpolate(node.firstMessage, state.variables));

// Create extraction tools (one per variable)
const extractionTools = node.extractVariables.map(varConfig =>
  createExtractionTool(varConfig, state)
);

// Create function tools from node.tools
const functionTools = node.tools.map(toolDef =>
  createFunctionTool(toolDef, state)
);

// Add all tools to agent
agent.tools = [...extractionTools, ...functionTools];

// Wait for all required variables to be extracted
await waitForExtractionComplete(node.extractVariables, state);

// Proceed to next node
const nextNode = await evaluateEdges(node, state);
```

**Key Mechanisms:**

- **One Tool Per Variable:** Each variable gets its own extraction tool for reliability
- **Structured Output:** Zod schema ensures type safety
- **Validation + Retry:** Invalid extractions trigger user clarification
- **State Tracking:** Variables stored in central execution state

### API Request Node

**Workflow JSON:**
```json
{
  "id": "book_appointment",
  "type": "apiRequest",
  "name": "Book Appointment",
  "apiRequest": {
    "method": "POST",
    "url": "https://api.clinic.com/appointments",
    "headers": {
      "Authorization": "Bearer {{api_token}}",
      "Content-Type": "application/json"
    },
    "body": {
      "patient_name": "{{patient_name}}",
      "dob": "{{date_of_birth}}",
      "type": "{{appointment_type}}"
    },
    "responseMapping": {
      "confirmation_number": "data.confirmationId",
      "appointment_time": "data.scheduledTime"
    }
  }
}
```

**Execution Flow:**

1. **Interpolate Variables**
   - Replace `{{variableName}}` in URL, headers, body
   - Use current execution state variables

2. **Make HTTP Request**
   - Use fetch or axios
   - Handle errors with retry logic

3. **Store Response**
   - Extract fields using responseMapping paths
   - Store in execution state variables

4. **Emit Event**
   - `api-request-started`
   - `api-request-completed`
   - `api-request-failed`

5. **Proceed to Next Node**

**Implementation:**

```typescript
// Interpolate request config
const request = {
  method: node.apiRequest.method,
  url: interpolate(node.apiRequest.url, state.variables),
  headers: interpolateObject(node.apiRequest.headers, state.variables),
  body: interpolateObject(node.apiRequest.body, state.variables),
};

// Execute request
const response = await fetch(request.url, {
  method: request.method,
  headers: request.headers,
  body: JSON.stringify(request.body),
});

const data = await response.json();

// Map response fields to variables
for (const [varName, path] of Object.entries(node.apiRequest.responseMapping)) {
  state.variables[varName] = extractFromPath(data, path);
}

// Emit event
emit('api-completed', { nodeId: node.id, response: data });
```

### Transfer Node

**Workflow JSON:**
```json
{
  "id": "transfer_to_doctor",
  "type": "transfer",
  "name": "Transfer to Doctor",
  "transfer": {
    "destination": "+1234567890",
    "transferPlan": {
      "message": "Let me transfer you to the doctor. Please hold.",
      "mode": "warm"
    }
  }
}
```

**Execution Flow:**

1. **Speak Transfer Message**
   - Announce the transfer

2. **Initiate Transfer**
   - Warm transfer: Keep current call active until connected
   - Cold transfer: Immediately end current call

3. **LiveKit Implementation:**
   - Use LiveKit's call transfer capabilities
   - Or hand off to different agent/room

**Implementation:**

```typescript
// Speak message
if (node.transfer.transferPlan?.message) {
  await agent.say(node.transfer.transferPlan.message);
}

// Execute transfer based on mode
if (node.transfer.transferPlan?.mode === 'warm') {
  // Keep agent active until transfer confirmed
  await livekitRoom.initiateWarmTransfer(node.transfer.destination);
} else {
  // Cold transfer - immediate handoff
  await livekitRoom.transfer(node.transfer.destination);
}

// Emit event
emit('call-transferred', {
  nodeId: node.id,
  destination: node.transfer.destination
});
```

### End Call Node

**Workflow JSON:**
```json
{
  "id": "end_call",
  "type": "endCall",
  "name": "End Call",
  "firstMessage": "Thank you for calling. Goodbye!"
}
```

**Execution Flow:**

1. **Speak Goodbye Message**
2. **Disconnect LiveKit Session**
3. **Mark Workflow Complete**
4. **Save Transcript & Variables**

**Implementation:**

```typescript
// Speak final message
if (node.firstMessage) {
  await agent.say(interpolate(node.firstMessage, state.variables));
}

// End session
await livekitRoom.disconnect();

// Update state
state.status = 'completed';
state.completedAt = new Date();

// Emit event
emit('workflow-completed', {
  workflowId: state.workflowId,
  variables: state.variables,
  duration: state.completedAt - state.startedAt
});
```

### Tool Node

**Workflow JSON:**
```json
{
  "id": "use_calendar_tool",
  "type": "tool",
  "name": "Check Calendar",
  "toolId": "calendar-check-availability"
}
```

**Execution Flow:**

1. **Lookup Tool** from tool library by toolId
2. **Execute Tool** with current context
3. **Store Result** in variables
4. **Proceed to Next Node**

**Implementation:**

```typescript
// Get tool from registry
const tool = toolRegistry.getTool(node.toolId);

if (!tool) {
  throw new Error(`Tool ${node.toolId} not found`);
}

// Execute tool with current state
const result = await tool.execute({
  variables: state.variables,
  context: state.conversationHistory,
});

// Store result
state.variables[`tool_result_${node.id}`] = result;

// Emit event
emit('tool-executed', {
  nodeId: node.id,
  toolId: node.toolId,
  result
});
```

### Global Node

**Workflow JSON:**
```json
{
  "id": "global_fallback",
  "type": "global",
  "name": "Fallback Handler",
  "isGlobal": true,
  "enterCondition": "user expresses confusion",
  "systemPrompt": "Help user get back on track",
  "firstMessage": "I sense some confusion. Let me help clarify."
}
```

**Execution Flow:**

1. **Register Global Node** at workflow start
2. **Monitor All Conversations** for enter condition
3. **Interrupt Current Flow** when condition matches
4. **Execute Global Node**
5. **Return to Previous Node** or specified node

**Implementation:**

```typescript
// Register global nodes at startup
const globalNodes = workflow.nodes.filter(n => n.isGlobal);

for (const globalNode of globalNodes) {
  // Create intent detection for enter condition
  const intentMatcher = createAIConditionMatcher(globalNode.enterCondition);

  // Monitor all conversations
  agent.on('user-speech-committed', async (transcript) => {
    const shouldEnter = await intentMatcher.check(transcript, state);

    if (shouldEnter) {
      // Save current state
      state.interruptedNodeId = state.currentNodeId;

      // Execute global node
      await executeNode(globalNode);

      // Return to interrupted node or proceed
      state.currentNodeId = state.interruptedNodeId;
    }
  });
}
```

## Edge Condition Evaluation

### Logic Conditions (Deterministic)

**Workflow JSON:**
```json
{
  "source": "start",
  "target": "new_patient_flow",
  "conditionType": "logic",
  "logicCondition": {
    "variable": "customer_type",
    "operator": "==",
    "value": "new"
  }
}
```

**Evaluation:**

```typescript
function evaluateLogicCondition(condition, state) {
  const varValue = state.variables[condition.variable];

  switch (condition.operator) {
    case '==':
      return varValue === condition.value;
    case '!=':
      return varValue !== condition.value;
    case '>':
      return varValue > condition.value;
    case '<':
      return varValue < condition.value;
    case '>=':
      return varValue >= condition.value;
    case '<=':
      return varValue <= condition.value;
    case 'contains':
      return String(varValue).includes(String(condition.value));
    default:
      return false;
  }
}
```

**Characteristics:**
- 100% deterministic
- Pure JavaScript evaluation
- No LLM involved
- Instant evaluation

### AI Conditions (LLM-Based)

**Workflow JSON:**
```json
{
  "source": "conversation",
  "target": "escalate_to_manager",
  "conditionType": "ai",
  "aiCondition": {
    "prompt": "User is frustrated or angry",
    "intent": "escalation_needed"
  }
}
```

**Evaluation:**

```typescript
async function evaluateAICondition(condition, state) {
  // Build focused yes/no prompt
  const prompt = `Based on this conversation, answer YES or NO:

Question: ${condition.prompt}

Recent conversation:
${state.conversationHistory.slice(-10).map(m => `${m.role}: ${m.content}`).join('\n')}

Answer (YES or NO only):`;

  // Use structured output for reliability
  const result = await llm.chat({
    messages: [{ role: 'user', content: prompt }],
    response_format: z.object({
      answer: z.enum(['YES', 'NO']),
      confidence: z.number().min(0).max(1),
    }),
    temperature: 0, // Deterministic as possible
  });

  return result.answer === 'YES' && result.confidence > 0.7;
}
```

**Characteristics:**
- Probabilistic (but constrained)
- Uses conversation context
- Returns boolean
- Confidence threshold applied

### Multiple Outgoing Edges

**Workflow JSON:**
```json
{
  "edges": [
    {
      "source": "triage",
      "target": "urgent_care",
      "conditionType": "logic",
      "logicCondition": { "variable": "urgency", "operator": "==", "value": "urgent" }
    },
    {
      "source": "triage",
      "target": "routine_booking",
      "conditionType": "logic",
      "logicCondition": { "variable": "urgency", "operator": "==", "value": "routine" }
    },
    {
      "source": "triage",
      "target": "clarify_urgency",
      "conditionType": null
    }
  ]
}
```

**Evaluation Strategy:**

1. **Evaluate conditions in order**
2. **First match wins**
3. **No-condition edge is fallback**

```typescript
async function determineNextNode(currentNode, state) {
  const outgoingEdges = workflow.edges.filter(e => e.source === currentNode.id);

  // No edges = terminal node
  if (outgoingEdges.length === 0) {
    return null;
  }

  // Single unconditional edge
  if (outgoingEdges.length === 1 && !outgoingEdges[0].conditionType) {
    return findNode(outgoingEdges[0].target);
  }

  // Evaluate conditions
  for (const edge of outgoingEdges) {
    let matches = false;

    if (!edge.conditionType) {
      matches = true; // Fallback edge
    } else if (edge.conditionType === 'logic') {
      matches = evaluateLogicCondition(edge.logicCondition, state);
    } else if (edge.conditionType === 'ai') {
      matches = await evaluateAICondition(edge.aiCondition, state);
    }

    if (matches) {
      emit('edge-taken', {
        edgeId: edge.id,
        from: edge.source,
        to: edge.target,
        conditionType: edge.conditionType
      });
      return findNode(edge.target);
    }
  }

  // No condition matched
  return null;
}
```

## Variable Extraction Strategy

### The Challenge

LLMs are probabilistic - they might:
- Skip extraction
- Hallucinate values
- Extract incorrect type
- Miss enum constraints

### The Solution: Forced Extraction with Structured Output

**Approach:**

1. **One Tool Per Variable** (not one tool for all)
2. **Zod Schema Enforcement** (type + enum validation)
3. **Validation + Retry** (up to 3 attempts)
4. **Block Progression** (don't proceed without required data)

**Example:**

```typescript
// Node requires customer_type
const node = {
  extractVariables: [
    {
      variableName: 'customer_type',
      type: 'string',
      enum: ['new', 'existing'],
      required: true,
    }
  ]
};

// Create extraction tool
const customerTypeTool = llm.tool({
  description: 'Record whether patient is new or existing. ONLY call this when user explicitly states if they are new or existing.',
  parameters: z.object({
    customer_type: z.enum(['new', 'existing'])
      .describe('Whether the patient is a new or existing patient')
  }),
  execute: async ({ customer_type }, { ctx }) => {
    // Store in state
    state.variables.customer_type = customer_type;

    // Emit event
    emit('variable-extracted', {
      variableName: 'customer_type',
      value: customer_type,
      nodeId: state.currentNodeId
    });

    // Mark as collected
    state.collectedVariables.add('customer_type');

    return `Understood, you are a ${customer_type} patient.`;
  }
});

// Add to agent
agent.tools = [customerTypeTool];

// Wait for extraction
await waitUntil(() => state.collectedVariables.has('customer_type'), {
  timeout: 60000, // 60 seconds
  onTimeout: async () => {
    // Explicitly ask
    await agent.say("Just to confirm, are you a new patient or an existing patient?");
  }
});

// Validate
if (!['new', 'existing'].includes(state.variables.customer_type)) {
  throw new Error('Invalid customer_type extracted');
}

// Proceed to next node
```

### Alternative: Direct Structured Output

For extracting multiple related fields in one shot:

```typescript
// Build schema from extractVariables
const schema = z.object({
  customer_type: z.enum(['new', 'existing']),
  appointment_type: z.enum(['checkup', 'consultation', 'followup']),
  urgency: z.enum(['routine', 'urgent']),
});

// Build extraction prompt
const prompt = `Analyze this conversation and extract the following information:
- customer_type: Whether patient is new or existing
- appointment_type: Type of appointment needed
- urgency: How urgent the appointment is

Conversation:
${state.conversationHistory.map(m => m.content).join('\n')}

Extract the information in JSON format:`;

// Use structured output
const result = await llm.chat({
  messages: [{ role: 'user', content: prompt }],
  response_format: schema,
  temperature: 0,
});

// Store all extracted variables
Object.assign(state.variables, result);
```

**When to use each:**

- **One Tool Per Variable:** More reliable, better for complex flows
- **Structured Output:** Faster, better for simple batch extraction

## Knowledge Base Integration

### Workflow JSON:

```json
{
  "id": "patient_info",
  "type": "conversation",
  "systemPrompt": "You are a medical receptionist...",
  "knowledgeBase": {
    "files": [
      {
        "id": "kb-file-123",
        "name": "clinic_policies.pdf",
        "type": "pdf"
      },
      {
        "id": "kb-file-456",
        "name": "insurance_info.md",
        "type": "markdown"
      }
    ],
    "searchStrategy": "semantic",
    "topK": 3
  }
}
```

### LiveKit Implementation:

**Option 1: RAG with Vector Database**

```typescript
// Pre-process knowledge base files
const vectorStore = await createVectorStore();

for (const file of node.knowledgeBase.files) {
  const content = await loadFile(file.id);
  const chunks = splitIntoChunks(content);
  const embeddings = await createEmbeddings(chunks);
  await vectorStore.add(embeddings, chunks);
}

// During conversation, augment system prompt with relevant context
agent.on('user-speech-committed', async (transcript) => {
  // Search knowledge base
  const relevantDocs = await vectorStore.search(transcript.text, {
    topK: node.knowledgeBase.topK
  });

  // Augment context
  const augmentedPrompt = `${node.systemPrompt}

Relevant information from knowledge base:
${relevantDocs.map(doc => doc.content).join('\n\n')}`;

  // Update agent instructions
  agent.updateInstructions(augmentedPrompt);
});
```

**Option 2: LiveKit's Built-in RAG Support**

```typescript
// Use LiveKit's RAG plugin if available
const ragPlugin = new LiveKitRAGPlugin({
  documents: node.knowledgeBase.files.map(f => ({
    id: f.id,
    content: loadFileContent(f.id),
  })),
  strategy: node.knowledgeBase.searchStrategy,
  topK: node.knowledgeBase.topK,
});

agent.use(ragPlugin);
```

## Tool Management

### Tool Registry

Centralized registry of all available tools:

```typescript
interface ToolRegistry {
  // Calendar tools
  'check-availability': CalendarCheckTool;
  'book-appointment': CalendarBookTool;
  'cancel-appointment': CalendarCancelTool;

  // CRM tools
  'lookup-patient': CRMLookupTool;
  'create-patient': CRMCreateTool;
  'update-patient': CRMUpdateTool;

  // Notification tools
  'send-sms': SMSTool;
  'send-email': EmailTool;
}
```

### Using Tools in Nodes

**Workflow JSON:**
```json
{
  "id": "scheduling",
  "type": "conversation",
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "check_availability",
        "description": "Check doctor availability for given date",
        "parameters": {
          "type": "object",
          "properties": {
            "date": { "type": "string", "description": "Date in YYYY-MM-DD" },
            "doctor_id": { "type": "string" }
          },
          "required": ["date"]
        }
      },
      "server": {
        "url": "https://api.clinic.com/tools/availability",
        "secret": "{{api_secret}}"
      }
    }
  ]
}
```

### LiveKit Implementation:

**Approach 1: Local Tool Execution**

```typescript
// Create LiveKit tool from workflow definition
const tool = llm.tool({
  description: toolDef.function.description,
  parameters: zodSchemaFromJSON(toolDef.function.parameters),
  execute: async (params, { ctx }) => {
    // Get tool from registry
    const impl = toolRegistry.get(toolDef.function.name);

    // Execute
    const result = await impl.execute(params, {
      variables: state.variables,
      context: ctx,
    });

    // Emit event
    emit('tool-called', {
      toolName: toolDef.function.name,
      params,
      result,
    });

    return result;
  }
});

agent.tools.push(tool);
```

**Approach 2: Remote Tool Execution (Server URL)**

```typescript
const tool = llm.tool({
  description: toolDef.function.description,
  parameters: zodSchemaFromJSON(toolDef.function.parameters),
  execute: async (params, { ctx }) => {
    // Call remote server
    const response = await fetch(toolDef.server.url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${interpolate(toolDef.server.secret, state.variables)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });

    const result = await response.json();

    emit('tool-called', {
      toolName: toolDef.function.name,
      params,
      result,
      remote: true,
    });

    return result;
  }
});
```

## Real-Time Tracking & Events

### Event System

Emit events at every step for UI updates:

```typescript
// Event types
type WorkflowEvent =
  | { type: 'workflow-started', workflowId: string, startedAt: Date }
  | { type: 'node-entered', nodeId: string, nodeName: string, timestamp: Date }
  | { type: 'node-completed', nodeId: string, duration: number }
  | { type: 'variable-extracted', variableName: string, value: any, nodeId: string }
  | { type: 'edge-evaluated', edgeId: string, conditionType: string, matched: boolean }
  | { type: 'edge-taken', edgeId: string, from: string, to: string }
  | { type: 'api-request-started', nodeId: string, url: string }
  | { type: 'api-request-completed', nodeId: string, response: any }
  | { type: 'tool-called', toolName: string, params: any, result: any }
  | { type: 'user-speech', text: string, timestamp: Date }
  | { type: 'agent-speech', text: string, timestamp: Date }
  | { type: 'workflow-completed', workflowId: string, completedAt: Date, variables: Record<string, any> }
  | { type: 'workflow-error', error: Error, nodeId: string };

// Event emitter
class WorkflowEventEmitter extends EventEmitter {
  emit(event: WorkflowEvent) {
    // Emit to local listeners
    super.emit(event.type, event);

    // Send to WebSocket for UI updates
    websocket.send(JSON.stringify(event));

    // Log to analytics
    analytics.track(event);
  }
}
```

### Frontend Integration

**WebSocket Connection:**

```typescript
// In WorkflowCanvas.tsx
const [executionState, setExecutionState] = useState<ExecutionState | null>(null);
const [activeNodeId, setActiveNodeId] = useState<string | null>(null);

useEffect(() => {
  const ws = new WebSocket('ws://localhost:3000/workflow-events');

  ws.onmessage = (event) => {
    const workflowEvent = JSON.parse(event.data);

    switch (workflowEvent.type) {
      case 'node-entered':
        setActiveNodeId(workflowEvent.nodeId);
        // Highlight node in canvas
        setNodes(nodes.map(n => ({
          ...n,
          className: n.id === workflowEvent.nodeId ? 'active-node' : ''
        })));
        break;

      case 'variable-extracted':
        // Update variables display
        setExecutionState(state => ({
          ...state,
          variables: {
            ...state.variables,
            [workflowEvent.variableName]: workflowEvent.value
          }
        }));
        break;

      case 'edge-taken':
        // Animate edge
        setEdges(edges.map(e => ({
          ...e,
          animated: e.id === workflowEvent.edgeId,
          className: e.id === workflowEvent.edgeId ? 'active-edge' : ''
        })));
        break;
    }
  };

  return () => ws.close();
}, []);
```

### Visual Feedback on Canvas

**Active Node Styling:**

```css
.active-node {
  border: 2px solid #10b981;
  box-shadow: 0 0 20px rgba(16, 185, 129, 0.5);
  animation: pulse 1.5s ease-in-out infinite;
}

.completed-node {
  border: 2px solid #6366f1;
  opacity: 0.7;
}

.active-edge {
  stroke: #10b981;
  stroke-width: 3px;
  animation: dash 1s linear infinite;
}
```

**Live Variables Panel:**

```tsx
<Card className="absolute top-4 right-4 w-80">
  <CardHeader>
    <CardTitle>Execution State</CardTitle>
  </CardHeader>
  <CardContent>
    <div className="space-y-2">
      <div>
        <Label>Current Node</Label>
        <Badge>{executionState?.currentNodeId}</Badge>
      </div>

      <div>
        <Label>Extracted Variables</Label>
        <div className="space-y-1">
          {Object.entries(executionState?.variables || {}).map(([key, value]) => (
            <div key={key} className="flex justify-between text-sm">
              <span className="font-mono">{key}</span>
              <span className="text-muted-foreground">{JSON.stringify(value)}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <Label>Status</Label>
        <Badge variant={executionState?.status === 'completed' ? 'success' : 'default'}>
          {executionState?.status}
        </Badge>
      </div>
    </div>
  </CardContent>
</Card>
```

## Model & Voice Configuration

### Node-Level Overrides

Workflow nodes can override global model/voice settings:

**Workflow JSON:**
```json
{
  "model": {
    "provider": "openai",
    "model": "gpt-4",
    "temperature": 0.7
  },
  "voice": {
    "provider": "elevenlabs",
    "voiceId": "default-voice"
  },
  "nodes": [
    {
      "id": "urgent_node",
      "type": "conversation",
      "model": {
        "provider": "openai",
        "model": "gpt-4-turbo",
        "temperature": 0
      },
      "voice": {
        "provider": "elevenlabs",
        "voiceId": "urgent-voice",
        "speed": 1.1
      }
    }
  ]
}
```

### LiveKit Implementation:

```typescript
async function configureAgentForNode(node, workflow) {
  // Determine model (node override or workflow default)
  const modelConfig = node.model || workflow.model || {
    provider: 'openai',
    model: 'gpt-4'
  };

  // Determine voice (node override or workflow default)
  const voiceConfig = node.voice || workflow.voice || {
    provider: 'elevenlabs',
    voiceId: 'default'
  };

  // Configure LiveKit agent
  const llm = createLLM(modelConfig);
  const tts = createTTS(voiceConfig);
  const stt = createSTT(node.transcriber || workflow.transcriber);

  const agent = new MultimodalAgent({
    llm,
    tts,
    stt,
    instructions: node.systemPrompt || workflow.systemPrompt,
  });

  return agent;
}

function createLLM(config) {
  switch (config.provider) {
    case 'openai':
      return new openai.LLM({
        model: config.model,
        temperature: config.temperature || 0.7,
        max_tokens: config.maxTokens,
      });
    case 'anthropic':
      return new anthropic.LLM({
        model: config.model,
        temperature: config.temperature || 0.7,
      });
    case 'groq':
      return new groq.LLM({
        model: config.model,
        temperature: config.temperature || 0.7,
      });
  }
}

function createTTS(config) {
  switch (config.provider) {
    case 'elevenlabs':
      return new elevenlabs.TTS({
        voice_id: config.voiceId,
        stability: config.stability,
        similarity_boost: config.similarityBoost,
        speed: config.speed,
      });
    case 'openai':
      return new openai.TTS({
        voice: config.voiceId,
        speed: config.speed,
      });
  }
}
```

## Consistency Guarantees

### What We Can Guarantee

✅ **Type Safety**
- Zod schemas enforce types at runtime
- Enum values validated before storing
- Numbers parsed and validated

✅ **Required Variables**
- Workflow won't proceed without required variables
- Retry logic ensures extraction
- Timeout triggers explicit confirmation

✅ **Deterministic Routing**
- Logic conditions use pure JavaScript
- Same input = same output
- No LLM randomness in logic paths

✅ **State Persistence**
- All variables stored centrally
- Conversation history preserved
- Can resume from interruption

✅ **Event Traceability**
- Every action emits event
- Full audit trail
- Replay capability

### What We Cannot Guarantee

❌ **LLM Consistency**
- LLMs are probabilistic
- Same conversation might extract differently
- Mitigation: structured output + validation

❌ **Perfect Intent Detection**
- AI conditions are approximate
- Depends on conversation clarity
- Mitigation: confidence thresholds

❌ **User Cooperation**
- User might not provide requested info
- User might provide invalid data
- Mitigation: retry logic + explicit asks

### Reliability Strategies

**1. Structured Output**
```typescript
// Force LLM to return valid JSON matching schema
response_format: z.object({
  customer_type: z.enum(['new', 'existing'])
})
```

**2. Validation + Retry**
```typescript
let attempts = 0;
while (attempts < 3 && !isValid(value)) {
  value = await extract();
  attempts++;
}
```

**3. Explicit Confirmation**
```typescript
// After extraction, confirm with user
await agent.say(`Just to confirm, you said ${value}. Is that correct?`);
const confirmation = await getYesNo();
if (!confirmation) {
  // Re-extract
}
```

**4. Temperature = 0 for Extraction**
```typescript
// Deterministic extraction
const result = await llm.chat({
  messages: [...],
  temperature: 0, // Most deterministic
});
```

**5. Confidence Scoring**
```typescript
// Only accept high-confidence extractions
const result = await llm.chat({
  response_format: z.object({
    value: z.string(),
    confidence: z.number().min(0).max(1)
  })
});

if (result.confidence < 0.8) {
  // Ask for clarification
}
```

## Testing Strategy

### Unit Tests

Test individual components:

```typescript
describe('WorkflowExecutor', () => {
  it('should execute conversation node', async () => {
    const node = { type: 'conversation', firstMessage: 'Hello' };
    const state = createMockState();
    const voiceLayer = createMockVoiceLayer();

    await executeNode(node, state, voiceLayer);

    expect(voiceLayer.speak).toHaveBeenCalledWith('Hello');
  });

  it('should force variable extraction', async () => {
    const node = {
      extractVariables: [
        { variableName: 'name', type: 'string', required: true }
      ]
    };

    const state = createMockState();
    const voiceLayer = {
      extractVariable: jest.fn().mockResolvedValue('John')
    };

    await executeNode(node, state, voiceLayer);

    expect(state.variables.name).toBe('John');
  });

  it('should evaluate logic conditions correctly', () => {
    const condition = {
      variable: 'age',
      operator: '>',
      value: 18
    };
    const state = { variables: { age: 25 } };

    const result = evaluateLogicCondition(condition, state);

    expect(result).toBe(true);
  });
});
```

### Integration Tests

Test full workflow execution:

```typescript
describe('Appointment Scheduler Workflow', () => {
  it('should complete full workflow for new patient', async () => {
    const workflow = loadWorkflow('appointment-scheduler.json');
    const executor = new WorkflowExecutor(workflow, livekitVoiceLayer);

    // Mock user responses
    mockUserSpeech('I am a new patient');
    mockUserSpeech('My name is John Smith');
    mockUserSpeech('My date of birth is March 15, 1985');

    const result = await executor.execute();

    expect(result.success).toBe(true);
    expect(result.variables.customer_type).toBe('new');
    expect(result.variables.patient_name).toBe('John Smith');
    expect(result.variables.confirmation_number).toBeDefined();
  });
});
```

### E2E Tests with LiveKit

Test actual voice interactions:

```typescript
describe('LiveKit Integration', () => {
  it('should handle real voice conversation', async () => {
    const room = await connectToLiveKitRoom();
    const workflow = loadWorkflow('simple-greeting.json');
    const executor = new WorkflowExecutor(workflow, new LiveKitVoiceLayer(room));

    await executor.start();

    // Simulate audio input
    await sendAudioChunk(room, recordedAudio('hello.wav'));

    // Wait for agent response
    const response = await waitForAgentSpeech(room);

    expect(response.text).toContain('Hello');
  });
});
```

## Deployment Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend (React)                        │
│  - WorkflowCanvas (already built)                            │
│  - Real-time execution visualization                         │
│  - WebSocket connection for events                           │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           │ HTTP/WebSocket
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                   Backend Server (Node.js)                   │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │          Workflow Executor Engine                    │   │
│  │  - Loads workflow JSON                               │   │
│  │  - Manages execution state                           │   │
│  │  - Evaluates conditions                              │   │
│  │  - Emits events                                      │   │
│  └─────────────────────────────────────────────────────┘   │
│                           │                                  │
│                           ▼                                  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │          LiveKit Voice Layer                         │   │
│  │  - LiveKit Agents SDK                                │   │
│  │  - Structured output handling                        │   │
│  │  - Function tool management                          │   │
│  └─────────────────────────────────────────────────────┘   │
│                           │                                  │
└───────────────────────────┼──────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                   LiveKit Cloud/Server                       │
│  - Real-time audio streaming                                │
│  - STT processing                                            │
│  - TTS synthesis                                             │
└─────────────────────────────────────────────────────────────┘
```

## Implementation Phases

### Phase 1: Core Executor (Week 1-2)
- [ ] Workflow executor engine
- [ ] State management
- [ ] Logic condition evaluation
- [ ] Node execution framework
- [ ] Event system

### Phase 2: LiveKit Integration (Week 3-4)
- [ ] LiveKit voice layer adapter
- [ ] Structured output implementation
- [ ] Function tool creation
- [ ] Variable extraction logic
- [ ] Model/voice configuration

### Phase 3: Advanced Features (Week 5-6)
- [ ] AI condition evaluation
- [ ] Knowledge base integration (RAG)
- [ ] Tool registry
- [ ] API request nodes
- [ ] Transfer nodes

### Phase 4: UI Integration (Week 7-8)
- [ ] WebSocket event streaming
- [ ] Real-time canvas updates
- [ ] Execution state display
- [ ] Variable tracking panel
- [ ] Transcript viewer

### Phase 5: Testing & Polish (Week 9-10)
- [ ] Unit tests
- [ ] Integration tests
- [ ] E2E tests with LiveKit
- [ ] Performance optimization
- [ ] Documentation

## Comparison with Vapi

| Feature | Vapi Workflows | Our LiveKit Implementation |
|---------|----------------|----------------------------|
| **Visual Builder** | ✅ Built-in | ✅ Already built (WorkflowCanvas) |
| **Node Types** | ✅ Conversation, API, Transfer, etc. | ✅ Same node types |
| **Conditional Routing** | ✅ AI + Logic | ✅ AI + Logic (same capability) |
| **Variable Extraction** | ✅ Managed by Vapi | ✅ Forced with structured output |
| **Real-time Tracking** | ✅ Dashboard | ✅ WebSocket events + UI updates |
| **Consistency** | ❓ Unknown (black box) | ✅ High (with validation + retry) |
| **Customization** | ❌ Limited | ✅ Full control |
| **Voice Provider** | ❌ Vapi only | ✅ Any (LiveKit supports all) |
| **Debugging** | ❌ Limited | ✅ Full visibility |
| **Cost** | 💰 Per minute | 💰 LLM + voice provider costs |
| **Testing** | ❌ Dashboard only | ✅ Automated tests |
| **Deployment** | ☁️ Vapi cloud | 🔧 Self-hosted or cloud |

## Summary

This architecture allows you to:

1. **Keep your visual workflow builder** - No changes needed to WorkflowCanvas
2. **Run workflows locally** - Full control over execution
3. **See exactly where you are** - Real-time events show current node, extracted variables, edges taken
4. **Ensure consistency** - Forced extraction + validation + retry logic
5. **Customize everything** - Models, voices, tools, knowledge bases
6. **Test thoroughly** - Unit tests, integration tests, E2E tests
7. **Debug easily** - Full visibility into every step

The key difference from Vapi:
- **Vapi:** Upload workflow → Black box execution → Limited visibility
- **Our approach:** Upload workflow → Transparent executor → Full visibility + control

You get the same visual workflow experience as Vapi's dashboard, but with complete control over how it executes and full visibility into what's happening at every step.
