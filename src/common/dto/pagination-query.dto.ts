import { Type } from 'class-transformer';
import { SortOrder } from '../enum/sort-order.enum';
import { IsEnum, IsInt, Max, Min } from 'class-validator';

export class PaginationQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.DESC;
}
