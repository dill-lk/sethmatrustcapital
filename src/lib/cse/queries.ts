import { queryOptions } from "@tanstack/react-query";
import { getAdmin, getBoard, getMessages, getPredictions, getStock } from "./app.functions";

export const boardQuery = queryOptions({ queryKey: ["board"], queryFn: () => getBoard(), staleTime: 20_000 });
export const stockQuery = (symbol: string) =>
  queryOptions({ queryKey: ["stock", symbol], queryFn: () => getStock({ data: { symbol } }), staleTime: 20_000 });
export const predictionsQuery = queryOptions({ queryKey: ["predictions"], queryFn: () => getPredictions() });
export const messagesQuery = queryOptions({ queryKey: ["messages"], queryFn: () => getMessages() });
export const adminQuery = queryOptions({ queryKey: ["admin"], queryFn: () => getAdmin() });
