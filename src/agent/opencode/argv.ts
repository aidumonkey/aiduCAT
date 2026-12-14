const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;

export function isSafeOpencodeSessionId(value: string | undefined): value is string {
  return typeof value === "string" && SAFE_ID.test(value);
}

/** OpenCode 2.x renamed the remote-server flag and removed -p/-u. */
export type OpencodeCliProtocol = "attach" | "server";

export function opencodeProtocolForVersion(version: string | undefined): OpencodeCliProtocol {
  const major = version?.match(/(?:^|\s|v)(\d+)(?:\.\d+){1,2}(?:\s|$)/)?.[1];
  return major && Number(major) >= 2 ? "server" : "attach";
}

export interface BuildOpencodeArgsInput {
  sessionId?: string;
  model?: string;
  effort?: string;
  attach?: string;
  server?: string;
  protocol?: OpencodeCliProtocol;
  password?: string;
  username?: string;
  thinking?: boolean;
  title?: string;
}

export function buildOpencodeArgs(input: BuildOpencodeArgsInput): string[] {
  const args = ["run", "--format", "json", "--auto"];

  if (input.thinking !== false) {
    args.push("--thinking");
  }

  if (input.title) {
    args.push("--title", input.title);
  }

  if (input.sessionId) {
    if (!isSafeOpencodeSessionId(input.sessionId)) {
      throw new Error(`invalid opencode session id: ${input.sessionId}`);
    }
    args.push("-s", input.sessionId);
  }

  if (input.model && input.model !== "default") {
    let modelArg = input.model;
    if (input.effort && input.effort !== "default" && !modelArg.includes("#")) {
      modelArg = `${modelArg}#${input.effort}`;
    }
    args.push("-m", modelArg);
  }

  const endpoint = input.server ?? input.attach;
  if (endpoint) {
    if (input.protocol === "server") {
      args.push("--server", endpoint);
    } else {
      args.push("--attach", endpoint);
      if (input.password) {
        args.push("-p", input.password);
      }
      if (input.username) {
        args.push("-u", input.username);
      }
    }
  }

  return args;
}
