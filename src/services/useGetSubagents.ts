import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import api from "./axios";
import { QUERY_KEYS } from "./keys";

export type SubagentPublic = {
  name: string;
  description: string;
};

/**
 * GET /subagents: the subagents the agent can delegate to. They belong to the
 * agent graph, so there is no switch: the agent decides when to use one. A
 * backend without the route answers 404, which reads as none.
 */
export const getSubagents = async (): Promise<SubagentPublic[]> => {
  try {
    const { data } = await api.get<{ data: SubagentPublic[] }>("/subagents");
    return data.data ?? [];
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return [];
    throw error;
  }
};

export const useGetSubagents = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: [QUERY_KEYS.subagents],
    queryFn: getSubagents,
    enabled,
    staleTime: 10 * 60 * 1000,
  });
