import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/enums';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserQueryDto } from './dto/user-query.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { DeleteProfileDto } from './dto/delete-profile.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(Role.ADMIN)
  findAll(@Query() query: UserQueryDto) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.usersService.findOne(user.userId, user.role, id);
  }

  @Get(':id/tasks')
  @Roles(Role.ADMIN)
  findUserTasks(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findUserTasks(id);
  }

  @Patch('me')
  updateMyProfile(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(user.userId, updateProfileDto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  updateUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(id, updateUserDto);
  }

  @Delete('me')
  deleteMyProfile(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Body() deleteProfileDto: DeleteProfileDto,
  ) {
    return this.usersService.deleteMyProfile(user.userId, deleteProfileDto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  deleteUser(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.usersService.deleteUser(user.userId, id);
  }
}
