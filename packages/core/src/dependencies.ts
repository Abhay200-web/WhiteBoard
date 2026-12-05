import { z } from 'zod';

/** A task this one has to wait for: its id and title, for the list in the task drawer. */
export const taskDependencySchema = z.object({
  id: z.string(),
  title: z.string(),
});
export type TaskDependency = z.infer<typeof taskDependencySchema>;
export const taskDependencyListSchema = z.array(taskDependencySchema);

/** One edge of the dependency graph: `taskId` waits for `dependsOnId`. */
export const dependencyEdgeSchema = z.object({
  taskId: z.string(),
  dependsOnId: z.string(),
});
export type DependencyEdge = z.infer<typeof dependencyEdgeSchema>;
export const dependencyEdgeListSchema = z.array(dependencyEdgeSchema);

export const addDependencyRequestSchema = z.object({
  dependsOnId: z.string().min(1),
});
export type AddDependencyRequest = z.input<typeof addDependencyRequestSchema>;
