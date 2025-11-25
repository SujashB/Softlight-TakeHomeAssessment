"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2, Monitor, Camera, ImageIcon, PlayCircle, AlertCircle, Hand, X, Send, Pause, Play } from "lucide-react";
import { useState, useEffect, useRef } from "react";

interface AgentStep {
  action: string;
  params?: Record<string, any>;
  result?: any;
  error?: string;
  reasoning?: string;
}

interface Run {
  runId: string;
  task: string;
  status: string;
  steps: AgentStep[];
  currentStep?: number;
}

interface CaptureState {
  step: number;
  label: string;
  screenshot?: string;
  meta?: any;
}

// HITL Modal Component
function HITLModal({ 
  isOpen, 
  onClose, 
  onSubmit, 
  currentRun,
  isSubmitting 
}: { 
  isOpen: boolean; 
  onClose: () => void; 
  onSubmit: (feedback: string) => void;
  currentRun: Run | null;
  isSubmitting: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  
  if (!isOpen) return null;
  
  const handleSubmit = () => {
    if (feedback.trim()) {
      onSubmit(feedback.trim());
      setFeedback("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-[#1a1a1a] border border-[#3a3a3a] rounded-xl shadow-2xl shadow-purple-500/20 w-full max-w-2xl mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#3a3a3a] bg-gradient-to-r from-purple-900/50 to-pink-900/50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-purple-500/20 rounded-lg">
              <Hand className="h-5 w-5 text-purple-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Human-in-the-Loop</h2>
              <p className="text-sm text-gray-300">Guide the agent with your feedback</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-[#1e1e1e] rounded-lg transition-colors"
          >
            <X className="h-5 w-5 text-gray-300" />
          </button>
        </div>
        
        {/* Current context */}
        {currentRun && (
          <div className="p-4 bg-[#1e1e1e]/50 border-b border-[#3a3a3a]">
            <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Current Task</p>
            <p className="text-white text-sm">{currentRun.task}</p>
            {currentRun.steps.length > 0 && (
              <div className="mt-2">
                <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Last Action</p>
                <p className="text-gray-200 text-sm">
                  {currentRun.steps[currentRun.steps.length - 1]?.reasoning?.substring(0, 150) || 
                   currentRun.steps[currentRun.steps.length - 1]?.action}...
                </p>
              </div>
            )}
          </div>
        )}
        
        {/* Feedback input */}
        <div className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-200 mb-2">
              Your Guidance / Correction
            </label>
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="e.g., 'Click on the blue button instead', 'Use the search bar to find projects', 'The login button is at the top right'..."
              className="w-full h-32 px-4 py-3 bg-[#1e1e1e] border border-[#444] rounded-lg text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent resize-none"
              autoFocus
            />
          </div>
          
          {/* Quick suggestions */}
          <div>
            <p className="text-xs text-gray-400 uppercase tracking-wide mb-2">Quick Suggestions</p>
            <div className="flex flex-wrap gap-2">
              {[
                "Try clicking the button on the left",
                "Scroll down to see more options",
                "Look for a menu icon",
                "The input field needs different text",
                "Wait for the page to load",
              ].map((suggestion, idx) => (
                <button
                  key={idx}
                  onClick={() => setFeedback(suggestion)}
                  className="px-3 py-1.5 text-sm bg-[#1e1e1e] hover:bg-[#2a2a2a] text-gray-200 rounded-lg border border-[#3a3a3a] transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        </div>
        
        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-[#3a3a3a] bg-[#1e1e1e]/50">
          <Button
            variant="outline"
            onClick={onClose}
            className="border-[#444] text-gray-200 hover:bg-[#2a2a2a]"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!feedback.trim() || isSubmitting}
            className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" />
                Send Feedback
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const [taskInput, setTaskInput] = useState("");
  const [runs, setRuns] = useState<Run[]>([]);
  const [currentRun, setCurrentRun] = useState<Run | null>(null);
  const [capturedStates, setCapturedStates] = useState<CaptureState[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedScreenshot, setSelectedScreenshot] = useState<CaptureState | null>(null);
  
  // Live browser state
  const [browserRunning, setBrowserRunning] = useState(false);
  const [currentScreenshot, setCurrentScreenshot] = useState<string | null>(null);
  const [currentUrl, setCurrentUrl] = useState<string>("");
  const [browserError, setBrowserError] = useState<string | null>(null);
  
  // HITL state
  const [hitlModalOpen, setHitlModalOpen] = useState(false);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  
  // Pause state
  const [isPaused, setIsPaused] = useState(false);
  
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const capturePollingRef = useRef<NodeJS.Timeout | null>(null);
  const screenshotPollingRef = useRef<NodeJS.Timeout | null>(null);

  // Start live browser on mount
  useEffect(() => {
    startBrowser();
    
    return () => {
      if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
      if (capturePollingRef.current) clearInterval(capturePollingRef.current);
      if (screenshotPollingRef.current) clearInterval(screenshotPollingRef.current);
    };
  }, []);

  // Poll for screenshots when browser is running
  useEffect(() => {
    if (browserRunning) {
      screenshotPollingRef.current = setInterval(() => {
        fetchBrowserState();
      }, 500);
      
      return () => {
        if (screenshotPollingRef.current) {
          clearInterval(screenshotPollingRef.current);
          screenshotPollingRef.current = null;
        }
      };
    }
  }, [browserRunning]);

  // Poll for run updates
  useEffect(() => {
    if (currentRun && currentRun.status === "running") {
      pollingIntervalRef.current = setInterval(() => {
        fetchRunStatus(currentRun.runId);
      }, 1000);

      capturePollingRef.current = setInterval(() => {
        fetchCapturedStates(currentRun.runId);
      }, 500);

      return () => {
        if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
        if (capturePollingRef.current) clearInterval(capturePollingRef.current);
      };
    } else {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      if (capturePollingRef.current) {
        clearInterval(capturePollingRef.current);
        capturePollingRef.current = null;
      }
    }
  }, [currentRun?.runId, currentRun?.status]);

  // Auto-select latest screenshot for live preview
  useEffect(() => {
    if (capturedStates.length > 0) {
      setSelectedScreenshot(capturedStates[capturedStates.length - 1]);
    }
  }, [capturedStates]);

  const startBrowser = async () => {
    try {
      const response = await fetch('/api/live-browser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      });
      const data = await response.json();
      if (data.success) {
        setBrowserRunning(true);
        setBrowserError(null);
      } else {
        setBrowserError(data.error || 'Failed to start browser');
      }
    } catch (error) {
      setBrowserError(String(error));
    }
  };

  const fetchBrowserState = async () => {
    try {
      const response = await fetch('/api/live-browser');
      const data = await response.json();
      if (data.isRunning) {
        setBrowserRunning(true);
        if (data.screenshot) {
          setCurrentScreenshot(data.screenshot);
        }
        if (data.currentUrl) {
          setCurrentUrl(data.currentUrl);
        }
      } else {
        setBrowserRunning(false);
      }
    } catch (error) {
      console.error('Failed to fetch browser state:', error);
    }
  };

  const fetchRunStatus = async (runId: string) => {
    try {
      const response = await fetch(`/api/agent?runId=${runId}`);
      if (!response.ok) throw new Error(`Failed to fetch run status: ${response.status}`);
      const data = await response.json();
      
      if (currentRun?.runId === runId) {
        setCurrentRun(data);
      }
      
      setRuns((prev) => prev.map((run) => (run.runId === runId ? data : run)));
      
      if (data.status === "completed" || data.status === "error") {
        setIsRunning(false);
      }
    } catch (error) {
      console.error("Error fetching run status:", error);
    }
  };

  const fetchCapturedStates = async (runId: string) => {
    if (!runId) return;
    
    try {
      const response = await fetch(`/api/captures/${runId}`);
      if (!response.ok) {
        setCapturedStates([]);
        return;
      }
      
      const data = await response.json();
      
      if (data.captures && Array.isArray(data.captures)) {
        const states: CaptureState[] = data.captures.map((capture: any) => ({
          step: capture.step,
          label: capture.label,
          screenshot: capture.hasScreenshot 
            ? `/api/captures/${runId}/step_${capture.step}/screenshot.png?t=${Date.now()}`
            : undefined,
          meta: capture.meta,
        }));
        
        setCapturedStates(states);
      } else {
        setCapturedStates([]);
      }
    } catch (error) {
      setCapturedStates([]);
    }
  };

  const handleRun = async () => {
    if (!taskInput.trim()) return;
    
    const task = taskInput.trim();
    setIsRunning(true);
    setIsPaused(false); // Reset pause state for new run
    setTaskInput("");
    setCapturedStates([]);
    setSelectedScreenshot(null);
    
    // Ensure browser is started
    if (!browserRunning) {
      await startBrowser();
    }
    
    try {
      const response = await fetch('/api/agent', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task }),
      });
      
      if (!response.ok) {
        throw new Error(`Agent responded with status ${response.status}`);
      }
      
      const data = await response.json();
      const newRun: Run = {
        runId: data.runId,
        task: task,
        status: "running",
        steps: [],
      };
      
      setCurrentRun(newRun);
      setRuns((prev) => [newRun, ...prev]);
    } catch (error) {
      console.error("Error starting run:", error);
      setIsRunning(false);
      alert(`Failed to start task. Error: ${error}`);
    }
  };

  // Handle HITL feedback submission
  const handleHITLFeedback = async (feedback: string) => {
    if (!currentRun) return;
    
    setIsSubmittingFeedback(true);
    
    try {
      const response = await fetch('/api/agent/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: currentRun.runId,
          feedback: feedback,
        }),
      });
      
      if (response.ok) {
        setHitlModalOpen(false);
        // Add feedback as a step in the UI
        setCurrentRun(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            steps: [
              ...prev.steps,
              {
                action: 'human_feedback',
                reasoning: `🧑‍💻 **HUMAN GUIDANCE:** ${feedback}`,
              }
            ]
          };
        });
      } else {
        const data = await response.json();
        alert(`Failed to send feedback: ${data.error}`);
      }
    } catch (error) {
      console.error('Error sending feedback:', error);
      alert('Failed to send feedback');
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  // Handle pause/resume
  const handlePauseResume = async () => {
    if (!currentRun) return;
    
    const newPausedState = !isPaused;
    
    try {
      const response = await fetch('/api/agent/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: currentRun.runId,
          paused: newPausedState,
        }),
      });
      
      if (response.ok) {
        setIsPaused(newPausedState);
        // Add pause/resume as a step in the UI
        setCurrentRun(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            steps: [
              ...prev.steps,
              {
                action: newPausedState ? 'paused' : 'resumed',
                reasoning: newPausedState 
                  ? `⏸️ **AGENT PAUSED** - Click Resume to continue`
                  : `▶️ **AGENT RESUMED** - Continuing execution...`,
              }
            ]
          };
        });
      }
    } catch (error) {
      console.error('Error toggling pause:', error);
    }
  };

  const getActionIcon = (action: string) => {
    switch (action) {
      case "navigate":
        return "🌐";
      case "click":
        return "👆";
      case "type":
        return "⌨️";
      case "capture":
        return "📸";
      case "wait":
        return "⏳";
      case "done":
        return "✅";
      case "error":
        return "❌";
      case "human_feedback":
        return "🧑‍💻";
      case "paused":
        return "⏸️";
      case "resumed":
        return "▶️";
      default:
        return "🔧";
    }
  };

  const formatStepDescription = (step: AgentStep) => {
    if (step.reasoning) {
      return step.reasoning;
    }
    
    switch (step.action) {
      case "navigate":
        return `Navigating to ${step.params?.url}`;
      case "click":
        return `Clicking ${step.params?.selector}`;
      case "type":
        return `Typing into ${step.params?.selector}`;
      case "capture":
        return `Capturing: ${step.params?.label || 'screenshot'}`;
      case "wait":
        return `Waiting ${step.params?.ms}ms`;
      case "done":
        return "Task completed";
      case "error":
        return step.error || "An error occurred";
      default:
        return `${step.action}`;
    }
  };

  return (
    <main className="min-h-screen granite-bg p-8" style={{ fontFamily: "'Nunito', sans-serif" }}>
      <div className="max-w-[1800px] mx-auto space-y-8">
        <div className="text-center space-y-4">
          <h1 className="text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 via-pink-400 to-blue-400">
            AI Browser Agent
          </h1>
          <p className="text-gray-300 text-lg">
            Watch an AI agent demonstrate how to complete tasks in web applications
          </p>
        </div>

        <div className="grid grid-cols-12 gap-6">
          {/* Left Column - Task Input & Agent Execution */}
          <div className="col-span-4 space-y-6">
            {/* New Task Card */}
            <Card className="bg-[#252525] border-[#333] border-[#333] backdrop-blur">
              <CardHeader className="pb-3">
                <CardTitle className="text-white flex items-center gap-2">
                  <PlayCircle className="h-5 w-5 text-purple-400" />
                  New Task
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Input
                  placeholder="How do I create a project in Linear?"
                  value={taskInput}
                  onChange={(e) => setTaskInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleRun()}
                  className="bg-[#1a1a1a] border-[#444] text-white placeholder:text-gray-500 h-14 text-lg"
                  disabled={isRunning}
                />
                <Button
                  onClick={handleRun}
                  disabled={isRunning || !taskInput.trim()}
                  className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white shadow-lg shadow-purple-500/30 disabled:opacity-50 h-12 text-lg font-semibold"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Agent Running...
                    </>
                  ) : (
                    "Run Agent"
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Agent Execution Card */}
            <Card className="bg-[#252525] border-[#333] border-[#333] backdrop-blur h-[600px] flex flex-col">
              <CardHeader className="pb-3 border-b border-[#333]">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-white flex items-center gap-2">
                    <Loader2 className={`h-5 w-5 ${isRunning ? 'animate-spin text-purple-400' : 'text-gray-500'}`} />
                    Agent Execution
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    {/* Pause/Resume Button */}
                    <Button
                      onClick={handlePauseResume}
                      disabled={!isRunning}
                      size="sm"
                      className={`shadow-lg disabled:opacity-30 disabled:cursor-not-allowed ${
                        isPaused 
                          ? "bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-400 hover:to-emerald-400 shadow-green-500/20"
                          : "bg-gradient-to-r from-[#555] to-[#444] hover:from-[#666] hover:to-[#555] shadow-gray-500/20"
                      } text-white`}
                      title={isPaused ? "Resume agent execution" : "Pause agent execution"}
                    >
                      {isPaused ? (
                        <>
                          <Play className="h-4 w-4 mr-1.5" />
                          Resume
                        </>
                      ) : (
                        <>
                          <Pause className="h-4 w-4 mr-1.5" />
                          Pause
                        </>
                      )}
                    </Button>
                    
                    {/* HITL Button */}
                    <Button
                      onClick={() => setHitlModalOpen(true)}
                      disabled={!isRunning}
                      size="sm"
                      className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white shadow-lg shadow-amber-500/20 disabled:opacity-30 disabled:cursor-not-allowed"
                      title={isRunning ? "Click to guide the agent" : "Start a task first"}
                    >
                      <Hand className="h-4 w-4 mr-1.5" />
                      Intervene
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-1 overflow-y-auto p-4">
                {!currentRun && (
                  <div className="h-full flex flex-col items-center justify-center text-gray-400">
                    <Monitor className="h-16 w-16 mb-4 opacity-30" />
                    <p className="text-lg">Enter a task to get started</p>
                    <p className="text-sm mt-2 text-gray-500">
                      The agent will demonstrate the workflow
                    </p>
                  </div>
                )}
                {currentRun && (
                  <div className="space-y-1">
                    <div className="mb-4 p-3 bg-[#1e1e1e]/50 rounded-lg">
                      <p className="text-xs text-gray-400 uppercase tracking-wide">Task</p>
                      <p className="text-white font-medium">{currentRun.task}</p>
                    </div>
                    
                    {currentRun.steps.length === 0 && currentRun.status === "running" && (
                      <div className="flex items-center justify-center py-8 text-gray-300">
                        <Loader2 className="h-6 w-6 animate-spin mr-3" />
                        Starting agent...
                      </div>
                    )}
                    
                    {currentRun.steps.map((step, index) => (
                      <div
                        key={index}
                        className={`p-3 rounded-lg border transition-all ${
                          step.error
                            ? "bg-red-900/20 border-red-700/50"
                            : step.action === "done"
                            ? "bg-green-900/20 border-green-700/50"
                            : "bg-[#1e1e1e]/30 border-[#3a3a3a]/30"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span className="text-xl">{getActionIcon(step.action)}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-sm font-medium">
                              {formatStepDescription(step)}
                            </p>
                            {step.params && step.action !== "error" && (
                              <p className="text-gray-400 text-xs mt-1 truncate">
                                {JSON.stringify(step.params)}
                              </p>
                            )}
                          </div>
                          {step.result?.success && (
                            <CheckCircle2 className="h-4 w-4 text-green-500 flex-shrink-0" />
                          )}
                        </div>
                      </div>
                    ))}
                    
                    {currentRun.status === "completed" && (
                      <div className="mt-4 p-3 bg-green-900/20 border border-green-700/50 rounded-lg text-center">
                        <p className="text-green-400 font-semibold">✨ Task Completed</p>
                      </div>
                    )}
                    
                    {currentRun.status === "error" && (
                      <div className="mt-4 p-3 bg-red-900/20 border border-red-700/50 rounded-lg text-center">
                        <p className="text-red-400 font-semibold">❌ Task Failed</p>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column - Live Browser Preview */}
          <div className="col-span-8 space-y-6">
            {/* Live Browser Preview */}
            <Card className="bg-[#252525] border-[#333] border-[#333] backdrop-blur">
              <CardHeader className="pb-3 border-b border-[#333]">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-white flex items-center gap-2">
                    <Monitor className="h-5 w-5 text-blue-400" />
                    Live Browser Preview
                  </CardTitle>
                  <div className="flex items-center gap-3">
                    {browserRunning ? (
                      <span className="flex items-center gap-2 text-green-400 text-sm">
                        <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                        Connected
                      </span>
                    ) : (
                      <span className="flex items-center gap-2 text-yellow-400 text-sm">
                        <AlertCircle className="h-4 w-4" />
                        Starting...
                      </span>
                    )}
                    {currentUrl && (
                      <span className="text-gray-400 text-sm truncate max-w-[400px]">
                        {currentUrl}
                      </span>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                <div className="aspect-video bg-[#0f0f0f] rounded-lg overflow-hidden border border-[#333] relative">
                  {currentScreenshot ? (
                    <img
                      src={currentScreenshot}
                      alt="Live browser view"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-500">
                      <Monitor className="h-24 w-24 mb-4 opacity-20" />
                      <p className="text-xl">
                        {browserRunning ? "Waiting for navigation..." : "Starting browser..."}
                      </p>
                      <p className="text-sm mt-2 text-gray-500">
                        The browser will show live updates as the agent works
                      </p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Captured Screenshots Gallery */}
            <Card className="bg-[#252525] border-[#333] border-[#333] backdrop-blur">
              <CardHeader className="pb-3 border-b border-[#333]">
                <CardTitle className="text-white flex items-center gap-2">
                  <Camera className="h-5 w-5 text-pink-400" />
                  Captured Screenshots
                  {capturedStates.length > 0 && (
                    <span className="ml-2 px-2 py-0.5 bg-pink-500/20 text-pink-400 text-sm rounded-full">
                      {capturedStates.length}
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                {capturedStates.length === 0 ? (
                  <div className="h-48 flex flex-col items-center justify-center text-gray-500">
                    <ImageIcon className="h-16 w-16 mb-4 opacity-20" />
                    <p className="text-lg">No screenshots captured yet</p>
                    <p className="text-sm mt-2 text-gray-500">
                      Screenshots will appear here as the agent captures UI states
                    </p>
                  </div>
                ) : (
                  <div className="flex gap-4 overflow-x-auto pb-2">
                    {capturedStates.map((capture, index) => (
                      <div
                        key={index}
                        className={`flex-shrink-0 cursor-pointer transition-all ${
                          selectedScreenshot?.step === capture.step 
                            ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-[#1a1a1a]' 
                            : 'hover:opacity-80'
                        }`}
                        onClick={() => setSelectedScreenshot(capture)}
                      >
                        <div className="w-64 h-40 bg-[#1e1e1e] rounded-lg overflow-hidden border border-[#333]">
                          {capture.screenshot ? (
                            <img
                              src={capture.screenshot}
                              alt={capture.label}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-500">
                              <ImageIcon className="h-8 w-8" />
                            </div>
                          )}
                        </div>
                        <p className="text-sm text-gray-300 mt-2 truncate max-w-64">
                          {capture.label || `Step ${capture.step}`}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
      
      {/* HITL Modal */}
      <HITLModal
        isOpen={hitlModalOpen}
        onClose={() => setHitlModalOpen(false)}
        onSubmit={handleHITLFeedback}
        currentRun={currentRun}
        isSubmitting={isSubmittingFeedback}
      />
    </main>
  );
}
