import { z } from 'zod';

/**
 * Schemas for the subset of Azure DevOps REST responses we consume. External input is
 * validated like any other untrusted data; unknown fields are ignored.
 */
export const identityRef = z.object({
  id: z.string(),
  displayName: z.string().default(''),
  uniqueName: z.string().default(''),
});
export type IdentityRef = z.infer<typeof identityRef>;

const list = <T extends z.ZodType>(item: T) => z.object({ value: z.array(item) });

export const projectsResponse = list(
  z.object({
    id: z.guid(),
    name: z.string(),
    description: z.string().nullish(),
    state: z.string().optional(),
  }),
);

export const teamsResponse = list(z.object({ id: z.guid(), name: z.string() }));

export const teamMembersResponse = list(
  z.object({ identity: identityRef, isTeamAdmin: z.boolean().optional() }),
);

export const teamFieldValuesResponse = z.object({
  field: z.object({ referenceName: z.string() }).optional(),
  values: z.array(z.object({ value: z.string(), includeChildren: z.boolean().default(false) })),
});

export const iterationsResponse = list(
  z.object({
    id: z.guid(),
    name: z.string(),
    path: z.string(),
    attributes: z
      .object({
        startDate: z.string().nullish(),
        finishDate: z.string().nullish(),
        timeFrame: z.string().nullish(),
      })
      .optional(),
  }),
);

export const workItemTypesResponse = list(z.object({ name: z.string() }));

export const workItemTypeStatesResponse = list(
  z.object({ name: z.string(), category: z.string() }),
);

export const reportingRevisionsResponse = z.object({
  values: z.array(
    z.object({
      id: z.number().int(),
      rev: z.number().int(),
      fields: z.record(z.string(), z.unknown()),
    }),
  ),
  continuationToken: z.string().nullish(),
  isLastBatch: z.boolean().default(true),
});
export const workItemRevisionsResponse = z.object({
  value: reportingRevisionsResponse.shape.values,
});
export const wiqlResponse = z.object({
  workItems: z.array(z.object({ id: z.number().int() })),
});
export type ReportingRevision = z.infer<typeof reportingRevisionsResponse>['values'][number];

export const commentsResponse = z.object({
  comments: z.array(
    z.object({
      id: z.number().int(),
      text: z.string().nullish(),
      createdBy: identityRef.nullish(),
      createdDate: z.string(),
      modifiedDate: z.string().nullish(),
      isDeleted: z.boolean().optional(),
    }),
  ),
  continuationToken: z.string().nullish(),
});
export type AdoComment = z.infer<typeof commentsResponse>['comments'][number];

export const boardsResponse = list(z.object({ id: z.string(), name: z.string() }));

export const boardColumnsResponse = list(
  z.object({
    name: z.string(),
    columnType: z.string().optional(),
    stateMappings: z.record(z.string(), z.string()).default({}),
  }),
);

export interface IterationNode {
  identifier: string;
  name: string;
  path: string;
  attributes?: { startDate?: string | null; finishDate?: string | null } | null;
  children?: IterationNode[] | null;
}
export const iterationNodeResponse: z.ZodType<IterationNode> = z.lazy(() =>
  z.object({
    identifier: z.guid(),
    name: z.string(),
    path: z.string(),
    attributes: z
      .object({ startDate: z.string().nullish(), finishDate: z.string().nullish() })
      .partial()
      .nullish(),
    children: z.array(iterationNodeResponse).nullish(),
  }),
);

export const workItemTextResponse = z.object({
  fields: z.record(z.string(), z.unknown()),
});

export const workItemIterationResponse = z.object({
  fields: z.object({ 'System.IterationPath': z.string().optional() }).partial(),
});

/** Batch read of work items with only the area path (errorPolicy=omit gives null for missing ids). */
export const workItemAreaBatchResponse = z.object({
  value: z.array(
    z
      .object({
        id: z.number(),
        fields: z.object({ 'System.AreaPath': z.string().optional() }).passthrough(),
      })
      .nullable(),
  ),
});

/** Batch read of a work item's children: enough to list them (title, state, owner, dates). */
export const workItemChildBatchResponse = z.object({
  value: z.array(
    z
      .object({
        id: z.number(),
        fields: z
          .object({
            'System.WorkItemType': z.string().optional(),
            'System.Title': z.string().optional(),
            'System.State': z.string().optional(),
            'System.AreaPath': z.string().optional(),
            'System.IterationPath': z.string().optional(),
            'System.CreatedDate': z.string().optional(),
            'System.ChangedDate': z.string().optional(),
            'Microsoft.VSTS.Common.ActivatedDate': z.string().optional(),
            'Microsoft.VSTS.Common.ClosedDate': z.string().optional(),
            'System.AssignedTo': z
              .object({
                id: z.string(),
                displayName: z.string(),
                uniqueName: z.string().optional(),
              })
              .passthrough()
              .optional(),
          })
          .passthrough(),
      })
      .nullable(),
  ),
});
export type AdoChildItem = NonNullable<z.infer<typeof workItemChildBatchResponse>['value'][number]>;

/** Batch read of work items with only who they are assigned to. */
export const workItemAssigneeBatchResponse = z.object({
  value: z.array(
    z
      .object({
        id: z.number(),
        fields: z
          .object({
            'System.AssignedTo': z
              .object({ id: z.string(), displayName: z.string() })
              .passthrough()
              .optional(),
          })
          .passthrough(),
      })
      .nullable(),
  ),
});

export const workItemRelationsResponse = z.object({
  relations: z
    .array(
      z.object({
        rel: z.string(),
        url: z.string(),
        attributes: z
          .object({ name: z.string().optional(), resourceSize: z.number().optional() })
          .partial()
          .optional(),
      }),
    )
    .nullish(),
});
