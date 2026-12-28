// Decision Frames — SHA-256 cryptographic sealing for non-repudiation
import { DecisionFrame, SEKEDOutput } from "../types";
import crypto from "crypto";

export function sealDecisionFrame(
  agentId: number,
  prompt: string,
  contextWindow: string,
  sekedScores: SEKEDOutput,
  action: string,
): DecisionFrame {
  const frameId = crypto.randomUUID();
  const timestamp = new Date().toISOString();

  const payload = `${frameId}:${agentId}:${prompt}:${contextWindow}:${sekedScores.signature}:${action}:${timestamp}`;
  const sha256Hash = crypto.createHash("sha256").update(payload).digest("hex");
  const nonRepudiationProof = crypto.createHash("sha256")
    .update(`${sha256Hash}:${sekedScores.signature}:${timestamp}`)
    .digest("hex");

  return {
    frameId,
    agentId,
    prompt,
    contextWindow,
    sekedScores,
    action,
    sha256Hash,
    timestamp,
    nonRepudiationProof,
  };
}

export function verifyFrame(frame: DecisionFrame): boolean {
  const payload = `${frame.frameId}:${frame.agentId}:${frame.prompt}:${frame.contextWindow}:${frame.sekedScores.signature}:${frame.action}:${frame.timestamp}`;
  const recomputed = crypto.createHash("sha256").update(payload).digest("hex");
  return recomputed === frame.sha256Hash;
}

export function deterministicReplay(frame: DecisionFrame, sekedOutput: SEKEDOutput): boolean {
  return frame.sekedScores.state === sekedOutput.state &&
    frame.sekedScores.signature === sekedOutput.signature;
}
