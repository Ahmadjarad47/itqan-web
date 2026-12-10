import {
  ClassificationDraft,
  ConfigurationPreview,
  ConfigurationSelection,
  ContractDraft,
  EntityId,
  NodeImpact,
  NodeVersion,
  Paged,
  ProductionOrder,
  ProductionOrderRow,
  ProductionOrderStatus,
  ProductionUnit,
  ProjectItem,
  RelatedCompatibility,
  SerialPart,
  VersionPair,
} from '../models';

/** Port to spec 13: versions, relations and the compatibility matrix, configurations, contracts (production orders) and serial units. */
export abstract class ConfigurationGateway {
  abstract items(projectId: EntityId): Promise<ProjectItem[]>;
  /** Fixed or variable, and the role. The component's version is the ETag. */
  abstract classify(nodeId: EntityId, nodeVersion: number, draft: ClassificationDraft): Promise<void>;

  abstract versions(nodeId: EntityId): Promise<NodeVersion[]>;
  abstract addVersion(
    nodeId: EntityId,
    description: string,
    materialId: EntityId | null,
    compatibility: readonly RelatedCompatibility[],
  ): Promise<NodeVersion>;
  abstract updateVersion(version: NodeVersion, description: string, materialId: EntityId | null, retired: boolean): Promise<NodeVersion>;
  abstract removeVersion(version: NodeVersion): Promise<void>;
  /** Part 19 (K1): the component's current version, one of its active versions. The component's version is the ETag. */
  abstract setCurrentVersion(nodeId: EntityId, nodeVersion: number, versionId: EntityId): Promise<void>;

  abstract impacts(projectId: EntityId): Promise<NodeImpact[]>;
  abstract addImpact(
    projectId: EntityId,
    influencerNodeId: EntityId,
    affectedNodeId: EntityId,
    description: string,
    pairs: readonly VersionPair[],
  ): Promise<NodeImpact>;
  abstract removeImpact(impact: NodeImpact): Promise<void>;
  /** Replaces the whole matrix of a relation. */
  abstract setCompatibility(impact: NodeImpact, pairs: readonly VersionPair[]): Promise<NodeImpact>;

  /** Previews a configuration from the choices so far. Saves nothing. */
  abstract resolve(projectId: EntityId, selections: readonly ConfigurationSelection[], quantity: number): Promise<ConfigurationPreview>;
  abstract signContract(projectId: EntityId, draft: ContractDraft): Promise<ProductionOrder>;

  abstract orders(query: { projectId?: EntityId; status?: ProductionOrderStatus; q?: string; page: number; pageSize: number }): Promise<Paged<ProductionOrderRow>>;
  abstract order(id: EntityId): Promise<ProductionOrder>;
  abstract reserveAgain(order: ProductionOrder): Promise<ProductionOrder>;
  abstract start(order: ProductionOrder, acknowledgeShortage: boolean): Promise<ProductionOrder>;
  abstract cancel(order: ProductionOrder): Promise<ProductionOrder>;
  abstract release(order: ProductionOrder): Promise<ProductionOrder>;

  abstract units(query: { state?: string; projectId?: EntityId; page: number; pageSize: number }): Promise<Paged<ProductionUnit>>;
  abstract unitParts(unitId: EntityId): Promise<SerialPart[]>;
}
