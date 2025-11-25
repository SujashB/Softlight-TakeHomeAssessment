import OpenAI from 'openai';

export interface AgentStep {
  action: string;
  params?: Record<string, any>;
  result?: any;
  error?: string;
  reasoning?: string;
}

export interface AgentState {
  runId: string;
  task: string;
  status: 'idle' | 'running' | 'completed' | 'error';
  steps: AgentStep[];
  currentStep: number;
}

// System prompt for the agent
const SYSTEM_PROMPT = `You are an AI agent that helps users navigate web applications by demonstrating how to complete tasks.

Your goal is to show users how to accomplish tasks in web apps like Linear, Notion, Asana, etc.

You have access to the following tools:
1. navigate(url: string) - Navigate to a URL
2. click(selector: string) - Click on an element using a CSS selector
3. type(selector: string, text: string) - Type text into an input field
4. wait(ms: number) - Wait for a specified time in milliseconds
5. capture(label: string) - Capture the current state with a descriptive label
6. done() - Mark the task as complete

For each step, respond with a JSON object in this exact format:
{
  "reasoning": "Brief explanation of what you're doing and why",
  "action": "action_name",
  "params": { "param1": "value1" }
}

Important rules:
1. Always start by navigating to the relevant web app
2. After each navigation or significant UI change, use capture() to document the state
3. Use descriptive labels when capturing (e.g., "Project creation modal", "Settings page")
4. If you need to log in, use the provided credentials
5. Be specific with CSS selectors - prefer data-testid, id, or specific class names
6. Capture 3-5 key UI states for each workflow
7. When the task is complete, call done()

CREDENTIALS (use these when logging in):
Email: {{EMAIL}}
Password: {{PASSWORD}}`;

export class FrontendAgent {
  private openai: OpenAI;
  private state: AgentState;
  private onStepCallback?: (step: AgentStep) => void;
  private onScreenshotCallback?: (screenshot: string, label: string) => void;
  private credentials: { email: string; password: string };

  constructor(
    apiKey: string,
    credentials: { email: string; password: string },
    onStep?: (step: AgentStep) => void,
    onScreenshot?: (screenshot: string, label: string) => void
  ) {
    this.openai = new OpenAI({ 
      apiKey,
      dangerouslyAllowBrowser: true // Allow browser usage for Next.js client
    });
    this.state = {
      runId: '',
      task: '',
      status: 'idle',
      steps: [],
      currentStep: 0,
    };
    this.onStepCallback = onStep;
    this.onScreenshotCallback = onScreenshot;
    this.credentials = credentials;
  }

  async runTask(runId: string, task: string, liveBrowserApi: string): Promise<AgentState> {
    this.state = {
      runId,
      task,
      status: 'running',
      steps: [],
      currentStep: 0,
    };

    // Build system prompt with credentials
    const systemPrompt = SYSTEM_PROMPT
      .replace('{{EMAIL}}', this.credentials.email)
      .replace('{{PASSWORD}}', this.credentials.password);

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Task: ${task}\n\nPlease demonstrate how to complete this task step by step. Start now.` }
    ];

    try {
      let isDone = false;
      let maxSteps = 20; // Safety limit

      while (!isDone && this.state.currentStep < maxSteps) {
        // Get next action from LLM
        const completion = await this.openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages,
          temperature: 0.3,
          max_tokens: 500,
        });

        const response = completion.choices[0]?.message?.content;
        if (!response) {
          throw new Error('No response from LLM');
        }

        // Parse the JSON response
        let actionData: { reasoning: string; action: string; params?: Record<string, any> };
        try {
          // Extract JSON from response (handle potential markdown formatting)
          const jsonMatch = response.match(/\{[\s\S]*\}/);
          if (!jsonMatch) {
            throw new Error('No JSON found in response');
          }
          actionData = JSON.parse(jsonMatch[0]);
        } catch (parseError) {
          console.error('Failed to parse LLM response:', response);
          throw new Error(`Failed to parse LLM response: ${parseError}`);
        }

        // Create step
        const step: AgentStep = {
          action: actionData.action,
          params: actionData.params,
          reasoning: actionData.reasoning,
        };

        // Execute the action
        let actionResult: any;
        let screenshot: string | null = null;

        if (actionData.action === 'done') {
          isDone = true;
          step.result = { success: true, message: 'Task completed' };
        } else {
          // Execute browser action
          const browserResult = await this.executeBrowserAction(
            liveBrowserApi,
            actionData.action,
            actionData.params || {}
          );
          
          actionResult = browserResult;
          step.result = browserResult;
          screenshot = browserResult.screenshot;

          if (!browserResult.success) {
            step.error = browserResult.error;
          }
        }

        // Add step to state
        this.state.steps.push(step);
        this.state.currentStep++;

        // Notify callbacks
        if (this.onStepCallback) {
          this.onStepCallback(step);
        }
        if (screenshot && this.onScreenshotCallback && actionData.action === 'capture') {
          this.onScreenshotCallback(screenshot, actionData.params?.label || `Step ${this.state.currentStep}`);
        }

        // Add to conversation history
        messages.push({ role: 'assistant', content: response });
        messages.push({ 
          role: 'user', 
          content: `Action "${actionData.action}" executed. Result: ${JSON.stringify(actionResult || { success: true })}. Continue with the next step.`
        });

        // Small delay between steps
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      this.state.status = 'completed';
    } catch (error) {
      console.error('Agent error:', error);
      this.state.status = 'error';
      this.state.steps.push({
        action: 'error',
        error: String(error),
      });
    }

    return this.state;
  }

  private async executeBrowserAction(
    apiUrl: string,
    action: string,
    params: Record<string, any>
  ): Promise<{ success: boolean; screenshot?: string; error?: string }> {
    try {
      let browserAction: string;
      let browserParams: Record<string, any> = {};

      switch (action) {
        case 'navigate':
          browserAction = 'navigate';
          browserParams = { url: params.url };
          break;
        case 'click':
          browserAction = 'click';
          browserParams = { selector: params.selector };
          break;
        case 'type':
          browserAction = 'type';
          browserParams = { selector: params.selector, text: params.text };
          break;
        case 'wait':
          // Just wait locally
          await new Promise(resolve => setTimeout(resolve, params.ms || 1000));
          // Then capture screenshot
          browserAction = 'screenshot';
          break;
        case 'capture':
          browserAction = 'screenshot';
          break;
        default:
          return { success: false, error: `Unknown action: ${action}` };
      }

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: browserAction, params: browserParams }),
      });

      const result = await response.json();
      return result;
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  getState(): AgentState {
    return { ...this.state };
  }
}

