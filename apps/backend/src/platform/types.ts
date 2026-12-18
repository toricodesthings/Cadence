import type { Context, Input } from "hono";
import type { Env } from "../types/env";
import type { AuthVariables } from "./auth";

export type AppEnv = {
    Bindings: Env;
    Variables: AuthVariables;
};

export type AppContext<P extends string = string, I extends Input = Input> = Context<AppEnv, P, I>;
