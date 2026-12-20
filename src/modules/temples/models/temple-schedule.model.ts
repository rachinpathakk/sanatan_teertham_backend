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

import { ActivityType, RecurrenceType, ScheduleStatus } from '../temples.enums';
import { Facility } from './facility.model';
import { Temple } from './temple.model';

/**
 * A recurring activity at a temple (daily aarti, weekly bhajan…). Not an
 * event: date-specific programmes are events. Times are local to the temple.
 */
@Table({ tableName: 'temple_schedules', underscored: true, timestamps: true })
export class TempleSchedule extends Model<
  InferAttributes<TempleSchedule>,
  InferCreationAttributes<TempleSchedule>
> {
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: CreationOptional<string>;

  @ForeignKey(() => Temple)
  @Column({ type: DataType.UUID, allowNull: false })
  declare templeId: string;

  @ForeignKey(() => Facility)
  @Column({ type: DataType.UUID, allowNull: true })
  declare facilityId: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(200), allowNull: false })
  declare title: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: CreationOptional<string | null>;

  @Column({ type: DataType.STRING(30), allowNull: false })
  declare activityType: ActivityType;

  @Column({ type: DataType.STRING(10), allowNull: false })
  declare recurrenceType: RecurrenceType;

  /** ISO weekday 1 (Monday) … 7 (Sunday); WEEKLY only. */
  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare dayOfWeek: CreationOptional<number | null>;

  /** `HH:mm:ss`. */
  @Column({ type: DataType.TIME, allowNull: false })
  declare startTime: string;

  @Column({ type: DataType.TIME, allowNull: true })
  declare endTime: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare validFrom: CreationOptional<string | null>;

  @Column({ type: DataType.DATEONLY, allowNull: true })
  declare validUntil: CreationOptional<string | null>;

  @Default(ScheduleStatus.Active)
  @Column({ type: DataType.STRING(10), allowNull: false })
  declare status: CreationOptional<ScheduleStatus>;

  @CreatedAt
  declare createdAt: CreationOptional<Date>;

  @UpdatedAt
  declare updatedAt: CreationOptional<Date>;

  @BelongsTo(() => Temple)
  declare temple?: NonAttribute<Temple>;

  @BelongsTo(() => Facility)
  declare facility?: NonAttribute<Facility | null>;
}
