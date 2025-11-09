import { useState } from 'react';
import { X, MessageSquare, Wrench, Mic, Variable, FileText, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { WorkflowNode } from '@/services/vapi/workflow-types';
import { Badge } from '@/components/ui/badge';

interface NodeConfigPanelProps {
  node: WorkflowNode;
  onClose: () => void;
  onUpdate: (updatedNode: WorkflowNode) => void;
}

// Model options (you can fetch these from your API or config)
const MODEL_PROVIDERS = ['openai', 'anthropic', 'groq'] as const;
const MODELS_BY_PROVIDER = {
  openai: ['gpt-4', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  anthropic: ['claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku'],
  groq: ['llama-3-70b', 'mixtral-8x7b'],
};

const VOICE_PROVIDERS = ['elevenlabs', 'playht', 'rime-ai', 'neets', 'openai'] as const;

export function NodeConfigPanel({ node, onClose, onUpdate }: NodeConfigPanelProps) {
  const [nodeData, setNodeData] = useState<WorkflowNode>(node);

  const handleUpdate = (field: keyof WorkflowNode, value: any) => {
    const updated = { ...nodeData, [field]: value };
    setNodeData(updated);
    onUpdate(updated);
  };

  const handleAddVariable = () => {
    const newVariable = {
      variableName: 'new_variable',
      type: 'string' as const,
      prompt: 'Extract information from the conversation',
    };
    const updated = {
      ...nodeData,
      extractVariables: [...(nodeData.extractVariables || []), newVariable],
    };
    setNodeData(updated);
    onUpdate(updated);
  };

  const handleRemoveVariable = (index: number) => {
    const updated = {
      ...nodeData,
      extractVariables: nodeData.extractVariables?.filter((_, i) => i !== index),
    };
    setNodeData(updated);
    onUpdate(updated);
  };

  const isConversationNode = nodeData.type === 'conversation';
  const selectedProvider = nodeData.model?.provider || 'openai';

  return (
    <div className="absolute top-0 right-0 h-full w-96 bg-background border-l border-border shadow-2xl z-50 flex flex-col animate-in slide-in-from-right">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-purple-500/20 flex items-center justify-center">
            <MessageSquare className="w-4 h-4 text-purple-500" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">{nodeData.name || 'Node'}</h3>
            <Badge variant="secondary" className="text-xs">
              {nodeData.type}
            </Badge>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <Tabs defaultValue="general" className="w-full">
          <TabsList className="w-full grid grid-cols-4">
            <TabsTrigger value="general" className="text-xs">
              General
            </TabsTrigger>
            {isConversationNode && (
              <>
                <TabsTrigger value="conversation" className="text-xs">
                  Message
                </TabsTrigger>
                <TabsTrigger value="tools" className="text-xs">
                  Tools
                </TabsTrigger>
                <TabsTrigger value="knowledge" className="text-xs">
                  Knowledge
                </TabsTrigger>
              </>
            )}
          </TabsList>

          {/* General Tab */}
          <TabsContent value="general" className="p-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="node-name">Node Name</Label>
              <Input
                id="node-name"
                value={nodeData.name || ''}
                onChange={(e) => handleUpdate('name', e.target.value)}
                placeholder="Enter node name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-description">Description</Label>
              <Textarea
                id="node-description"
                value={nodeData.description || ''}
                onChange={(e) => handleUpdate('description', e.target.value)}
                placeholder="Describe what this node does"
                rows={3}
              />
            </div>

            {isConversationNode && (
              <>
                <div className="pt-4 border-t">
                  <div className="flex items-center gap-2 mb-3">
                    <Mic className="w-4 h-4 text-muted-foreground" />
                    <h4 className="font-medium text-sm">Model & Voice</h4>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="model-provider">Model Provider</Label>
                      <Select
                        value={nodeData.model?.provider || 'openai'}
                        onValueChange={(value) =>
                          handleUpdate('model', {
                            ...nodeData.model,
                            provider: value,
                            model: MODELS_BY_PROVIDER[value as keyof typeof MODELS_BY_PROVIDER][0],
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select provider" />
                        </SelectTrigger>
                        <SelectContent>
                          {MODEL_PROVIDERS.map((provider) => (
                            <SelectItem key={provider} value={provider}>
                              {provider}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="model-name">Model</Label>
                      <Select
                        value={nodeData.model?.model || ''}
                        onValueChange={(value) =>
                          handleUpdate('model', {
                            ...nodeData.model,
                            provider: selectedProvider,
                            model: value,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select model" />
                        </SelectTrigger>
                        <SelectContent>
                          {MODELS_BY_PROVIDER[selectedProvider as keyof typeof MODELS_BY_PROVIDER]?.map((model) => (
                            <SelectItem key={model} value={model}>
                              {model}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="voice-provider">Voice Provider</Label>
                      <Select
                        value={nodeData.voice?.provider || ''}
                        onValueChange={(value) =>
                          handleUpdate('voice', {
                            ...nodeData.voice,
                            provider: value,
                            voiceId: nodeData.voice?.voiceId || '',
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select voice provider" />
                        </SelectTrigger>
                        <SelectContent>
                          {VOICE_PROVIDERS.map((provider) => (
                            <SelectItem key={provider} value={provider}>
                              {provider}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="voice-id">Voice ID</Label>
                      <Input
                        id="voice-id"
                        value={nodeData.voice?.voiceId || ''}
                        onChange={(e) =>
                          handleUpdate('voice', {
                            ...nodeData.voice,
                            provider: nodeData.voice?.provider || '',
                            voiceId: e.target.value,
                          })
                        }
                        placeholder="Voice identifier"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Variable className="w-4 h-4 text-muted-foreground" />
                      <h4 className="font-medium text-sm">Variable Extraction</h4>
                    </div>
                    <Button variant="outline" size="sm" onClick={handleAddVariable}>
                      <Plus className="w-3 h-3 mr-1" />
                      Add
                    </Button>
                  </div>

                  {nodeData.extractVariables && nodeData.extractVariables.length > 0 ? (
                    <div className="space-y-2">
                      {nodeData.extractVariables.map((variable, index) => (
                        <Card key={index} className="p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 space-y-2">
                              <Input
                                value={variable.variableName}
                                onChange={(e) => {
                                  const updated = { ...nodeData };
                                  if (updated.extractVariables) {
                                    updated.extractVariables[index].variableName = e.target.value;
                                    setNodeData(updated);
                                    onUpdate(updated);
                                  }
                                }}
                                placeholder="variable_name"
                                className="font-mono text-xs"
                              />
                              <Select
                                value={variable.type}
                                onValueChange={(value) => {
                                  const updated = { ...nodeData };
                                  if (updated.extractVariables) {
                                    updated.extractVariables[index].type = value as any;
                                    setNodeData(updated);
                                    onUpdate(updated);
                                  }
                                }}
                              >
                                <SelectTrigger className="text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="string">String</SelectItem>
                                  <SelectItem value="number">Number</SelectItem>
                                  <SelectItem value="boolean">Boolean</SelectItem>
                                  <SelectItem value="object">Object</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemoveVariable(index)}
                            >
                              <Trash2 className="w-3 h-3 text-destructive" />
                            </Button>
                          </div>
                        </Card>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      No variables configured
                    </p>
                  )}
                </div>
              </>
            )}
          </TabsContent>

          {/* Conversation Tab */}
          {isConversationNode && (
            <TabsContent value="conversation" className="p-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="first-message">First Message</Label>
                <p className="text-xs text-muted-foreground">
                  Initial message when entering this node. Use {'{'}{'{'} variableName {'}'}{'}'}  for dynamic content
                </p>
                <Textarea
                  id="first-message"
                  value={nodeData.firstMessage || ''}
                  onChange={(e) => handleUpdate('firstMessage', e.target.value)}
                  placeholder="Hello! How can I help you?"
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="systemPrompt">System Prompt</Label>
                <p className="text-xs text-muted-foreground">
                  System instructions that guide the assistant's behavior in this node
                </p>
                <Textarea
                  id="systemPrompt"
                  value={nodeData.systemPrompt || nodeData.prompt || ''}
                  onChange={(e) => {
                    handleUpdate('systemPrompt', e.target.value);
                    // Also update prompt for backwards compatibility
                    handleUpdate('prompt', e.target.value);
                  }}
                  placeholder="You are a helpful assistant that..."
                  rows={12}
                  className="font-mono text-sm"
                />
              </div>
            </TabsContent>
          )}

          {/* Tools Tab */}
          {isConversationNode && (
            <TabsContent value="tools" className="p-4 space-y-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-muted-foreground" />
                  <h4 className="font-medium text-sm">Tools</h4>
                </div>
                <Button variant="outline" size="sm">
                  <Plus className="w-3 h-3 mr-1" />
                  Add Tool
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Attach tools that can be used during this conversation
              </p>

              {nodeData.tools && nodeData.tools.length > 0 ? (
                <div className="space-y-2">
                  {nodeData.tools.map((tool, index) => (
                    <Card key={index} className="p-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-sm">{tool.function.name}</p>
                          {tool.function.description && (
                            <p className="text-xs text-muted-foreground">
                              {tool.function.description}
                            </p>
                          )}
                        </div>
                        <Button variant="ghost" size="icon">
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground text-sm border-2 border-dashed rounded-lg">
                  No tools attached
                </div>
              )}
            </TabsContent>
          )}

          {/* Knowledge Base Tab */}
          {isConversationNode && (
            <TabsContent value="knowledge" className="p-4 space-y-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <h4 className="font-medium text-sm">Knowledge Base</h4>
                </div>
                <Button variant="outline" size="sm">
                  <Plus className="w-3 h-3 mr-1" />
                  Add File
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Attach knowledge base files for context
              </p>

              <div className="text-center py-8 text-muted-foreground text-sm border-2 border-dashed rounded-lg">
                No knowledge base files attached
              </div>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  );
}
