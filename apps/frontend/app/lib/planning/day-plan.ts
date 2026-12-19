import {
    planDay as planDayAt,
    type DayPlan,
    type DayPlanInput as DomainDayPlanInput,
    type Proposal,
} from "@cadence/domain/find-time";
import { formatInZone, type Zone } from "@cadence/domain/time";
import { formatChipTime } from "../utils/date-format";

export type { DayPlan };

export type DayPlanInput = Omit<DomainDayPlanInput, "now"> & { now: Date };

export function planDay(input: DayPlanInput): DayPlan {
    return planDayAt({ ...input, now: input.now.toISOString() });
}

export const proposalLabel = (proposal: Pick<Proposal, "start" | "end">, zone: Zone) =>
    `${formatInZone(proposal.start, zone, { weekday: "short" })} ${formatChipTime(proposal.start, proposal.end)}`;

export { formatTime as proposalTime } from "../utils/date-format";
