import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { UserSortBy } from '../enums/user-sort-by.enum';
import { Role } from '../../generated/prisma/enums';

export class UserQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsEnum(UserSortBy)
  sortBy: UserSortBy = UserSortBy.CREATED_AT;
}
