import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { TasksService } from './tasks.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role } from '../generated/prisma/client';
import { TaskQueryDto } from './dto/task-query-dto';

@Controller('tasks')
@UseGuards(JwtAuthGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  findAll(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Query() taskQueryDto: TaskQueryDto,
  ) {
    return this.tasksService.findAll(user.userId, taskQueryDto);
  } 

  @Get(':id')
  findOne(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tasksService.findOne(user.userId, id);
  }

  @Post()
  create(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Body() createTaskDto: CreateTaskDto,
  ) {
    return this.tasksService.create(user.userId, createTaskDto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Param('id', ParseIntPipe) id: number,
    @Body() updateTaskDto: UpdateTaskDto,
  ) {
    return this.tasksService.update(user.userId, id, updateTaskDto);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: { userId: number; email: string; role: Role },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tasksService.remove(user.userId, id);
  }
}
