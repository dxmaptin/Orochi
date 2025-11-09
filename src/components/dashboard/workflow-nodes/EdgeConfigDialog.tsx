import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { WorkflowEdge } from '@/services/vapi/workflow-types';

interface EdgeConfigDialogProps {
  edge: WorkflowEdge;
  open: boolean;
  onClose: () => void;
  onUpdate: (updatedEdge: WorkflowEdge) => void;
  onDelete?: () => void;
}

const OPERATORS = [
  { value: '==', label: 'Equals (==)' },
  { value: '!=', label: 'Not equals (!=)' },
  { value: '>', label: 'Greater than (>)' },
  { value: '<', label: 'Less than (<)' },
  { value: '>=', label: 'Greater or equal (>=)' },
  { value: '<=', label: 'Less or equal (<=)' },
  { value: 'contains', label: 'Contains' },
] as const;

export function EdgeConfigDialog({ edge, open, onClose, onUpdate, onDelete }: EdgeConfigDialogProps) {
  const [edgeData, setEdgeData] = useState<WorkflowEdge>(edge);
  const [conditionType, setConditionType] = useState<'none' | 'ai' | 'logic'>(
    edge.aiCondition ? 'ai' : edge.logicCondition ? 'logic' : 'none'
  );

  const handleUpdate = (field: keyof WorkflowEdge, value: any) => {
    const updated = { ...edgeData, [field]: value };
    setEdgeData(updated);
    onUpdate(updated);
  };

  const handleConditionTypeChange = (type: 'none' | 'ai' | 'logic') => {
    setConditionType(type);
    const updated = { ...edgeData };

    if (type === 'none') {
      updated.conditionType = undefined;
      updated.aiCondition = undefined;
      updated.logicCondition = undefined;
    } else if (type === 'ai') {
      updated.conditionType = 'ai';
      updated.aiCondition = {
        prompt: edgeData.aiCondition?.prompt || 'User wants to...',
        intent: edgeData.aiCondition?.intent || '',
      };
      updated.logicCondition = undefined;
    } else if (type === 'logic') {
      updated.conditionType = 'logic';
      updated.logicCondition = {
        expression: edgeData.logicCondition?.expression || '',
        variable: edgeData.logicCondition?.variable || '',
        operator: edgeData.logicCondition?.operator || '==',
        value: edgeData.logicCondition?.value || '',
      };
      updated.aiCondition = undefined;
    }

    setEdgeData(updated);
    onUpdate(updated);
  };

  const handleAIConditionUpdate = (field: keyof NonNullable<WorkflowEdge['aiCondition']>, value: string) => {
    const updated = {
      ...edgeData,
      aiCondition: {
        ...edgeData.aiCondition,
        [field]: value,
      } as WorkflowEdge['aiCondition'],
    };
    setEdgeData(updated);
    onUpdate(updated);
  };

  const handleLogicConditionUpdate = (
    field: keyof NonNullable<WorkflowEdge['logicCondition']>,
    value: string | number | boolean
  ) => {
    const updated = {
      ...edgeData,
      logicCondition: {
        ...edgeData.logicCondition,
        [field]: value,
      } as WorkflowEdge['logicCondition'],
    };
    setEdgeData(updated);
    onUpdate(updated);
  };

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle>Configure Connection</DialogTitle>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="space-y-6">
          {/* Label */}
          <div className="space-y-2">
            <Label htmlFor="edge-label">Connection Label (Optional)</Label>
            <Input
              id="edge-label"
              value={edgeData.label || ''}
              onChange={(e) => handleUpdate('label', e.target.value)}
              placeholder="e.g., Yes, No, Continue"
            />
          </div>

          {/* Condition Type Selector */}
          <div className="space-y-2">
            <Label>Condition Type</Label>
            <p className="text-xs text-muted-foreground">
              Choose how this connection should be evaluated
            </p>
            <Tabs value={conditionType} onValueChange={(value) => handleConditionTypeChange(value as any)}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="none">No Condition</TabsTrigger>
                <TabsTrigger value="ai">AI Condition</TabsTrigger>
                <TabsTrigger value="logic">Logic Condition</TabsTrigger>
              </TabsList>

              {/* No Condition Tab */}
              <TabsContent value="none" className="space-y-4 pt-4">
                <div className="text-center py-8 text-muted-foreground text-sm border-2 border-dashed rounded-lg">
                  <p>This connection will always be followed</p>
                  <p className="text-xs mt-2">No conditions applied</p>
                </div>
              </TabsContent>

              {/* AI Condition Tab */}
              <TabsContent value="ai" className="space-y-4 pt-4">
                <div className="space-y-4">
                  <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                    <p className="text-xs text-blue-900 dark:text-blue-100">
                      <strong>AI Conditions</strong> are evaluated by a language model based on the
                      conversation context. Use natural language to describe when this path should be taken.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ai-prompt">AI Evaluation Prompt</Label>
                    <p className="text-xs text-muted-foreground">
                      Describe the condition in natural language
                    </p>
                    <Textarea
                      id="ai-prompt"
                      value={edgeData.aiCondition?.prompt || ''}
                      onChange={(e) => handleAIConditionUpdate('prompt', e.target.value)}
                      placeholder="e.g., User wants to schedule an appointment"
                      rows={4}
                      className="font-mono text-sm"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ai-intent">Intent Name (Optional)</Label>
                    <p className="text-xs text-muted-foreground">
                      A short identifier for this intent (e.g., "schedule_appointment")
                    </p>
                    <Input
                      id="ai-intent"
                      value={edgeData.aiCondition?.intent || ''}
                      onChange={(e) => handleAIConditionUpdate('intent', e.target.value)}
                      placeholder="intent_name"
                      className="font-mono"
                    />
                  </div>

                  <div className="bg-muted/50 rounded-lg p-3">
                    <p className="text-xs font-medium mb-2">Example AI Conditions:</p>
                    <ul className="text-xs text-muted-foreground space-y-1">
                      <li>• "User wants to talk to a human agent"</li>
                      <li>• "Customer is asking about pricing"</li>
                      <li>• "User expressed frustration or anger"</li>
                      <li>• "Question is about technical support"</li>
                    </ul>
                  </div>
                </div>
              </TabsContent>

              {/* Logic Condition Tab */}
              <TabsContent value="logic" className="space-y-4 pt-4">
                <div className="space-y-4">
                  <div className="bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800 rounded-lg p-3">
                    <p className="text-xs text-purple-900 dark:text-purple-100">
                      <strong>Logic Conditions</strong> evaluate variables using operators. Use this for
                      deterministic routing based on extracted data.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="logic-variable">Variable Name</Label>
                    <p className="text-xs text-muted-foreground">
                      The variable to evaluate (use {'{'}{'{'} variableName {'}'}{'}'} format)
                    </p>
                    <Input
                      id="logic-variable"
                      value={edgeData.logicCondition?.variable || ''}
                      onChange={(e) => handleLogicConditionUpdate('variable', e.target.value)}
                      placeholder="e.g., city, age, sentiment"
                      className="font-mono"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="logic-operator">Operator</Label>
                    <Select
                      value={edgeData.logicCondition?.operator || '=='}
                      onValueChange={(value) => handleLogicConditionUpdate('operator', value)}
                    >
                      <SelectTrigger id="logic-operator">
                        <SelectValue placeholder="Select operator" />
                      </SelectTrigger>
                      <SelectContent>
                        {OPERATORS.map((op) => (
                          <SelectItem key={op.value} value={op.value}>
                            {op.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="logic-value">Value</Label>
                    <p className="text-xs text-muted-foreground">
                      The value to compare against
                    </p>
                    <Input
                      id="logic-value"
                      value={String(edgeData.logicCondition?.value || '')}
                      onChange={(e) => {
                        // Try to parse as number if it looks like one
                        const val = e.target.value;
                        const numVal = Number(val);
                        handleLogicConditionUpdate(
                          'value',
                          !isNaN(numVal) && val !== '' ? numVal : val
                        );
                      }}
                      placeholder="e.g., San Francisco, 18, true"
                      className="font-mono"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="logic-expression">Full Expression (Preview)</Label>
                    <div className="font-mono text-sm bg-muted px-3 py-2 rounded border">
                      {edgeData.logicCondition?.variable || '{{ variable }}'}{' '}
                      {edgeData.logicCondition?.operator || '=='}{' '}
                      {String(edgeData.logicCondition?.value || '""')}
                    </div>
                  </div>

                  <div className="bg-muted/50 rounded-lg p-3">
                    <p className="text-xs font-medium mb-2">Example Logic Conditions:</p>
                    <ul className="text-xs text-muted-foreground space-y-1">
                      <li>• {"{{ city == 'San Francisco' }}"}</li>
                      <li>• {"{{ age >= 18 }}"}</li>
                      <li>• {"{{ sentiment == 'positive' }}"}</li>
                      <li>• {"{{ total_price > 1000 }}"}</li>
                    </ul>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>

          {/* Actions */}
          <div className="flex justify-between pt-4 border-t">
            {onDelete ? (
              <Button variant="destructive" onClick={onDelete}>
                Delete Connection
              </Button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
