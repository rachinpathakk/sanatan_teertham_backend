import type {
  CreationOptional,
  InferAttributes,
  InferCreationAttributes,
  NonAttribute,
} from 'sequelize';
import {
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

import { FacilityAvailability } from '../temples.enums';
import { Facility } from './facility.model';
import { Temple } from './temple.model';

/** A facility at a temple, with its own availability. Unique (temple, facility). */
@Table({ tableName: 'temple_facilities', underscored: true, timestamps: true })
export class TempleFacility extends Model<
  InferAttributes<TempleFacility>,
  InferCreationAttributes<TempleFacility>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: false })
  declare templeId: string;

  @ForeignKey(() => Facility)
  @Column({ type: DataType.UUID, allowNull: false })
  declare facilityId: string;

  @Default(FacilityAvailability.Planned)
  @Column({ type: DataType.STRING(20), allowNull: false })
  declare availabilityStatus: CreationOptional<FacilityAvailability>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  /** Free text, e.g. "Daily 6:00-12:00 and 16:00-21:00". */
  @Column({ type: DataType.STRING(255), allowNull: true })
  declare operatingHours: CreationOptional<string | null>;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare capacity: CreationOptional<number | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare startDate: CreationOptional<string | null>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple>;

  @BelongsTo(() => Facility)
  declare facility?: NonAttribute<Facility>;
}
