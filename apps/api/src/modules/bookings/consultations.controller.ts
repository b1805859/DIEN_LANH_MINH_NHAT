import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  Max,
  Min,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { Prisma } from '@prisma/client';
import { addDays, dateKeyInTimeZone } from '../../common/utils/date';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../prisma/prisma.service';

class CreateConsultationDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  customerName!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value,
  )
  @Matches(/^(?:0|\+?84)(?:[35789]\d{8}|2\d{9})$/)
  customerPhone!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  notes?: string;
}

class ConsultationSearchDto {
  @IsIn(['all', 'pending', 'contacted'])
  status!: 'all' | 'pending' | 'contacted';

  @IsIn([0, 1, 7])
  days!: number;

  @IsString()
  @MaxLength(150)
  search!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page!: number;

  @IsInt()
  @Min(1)
  @Max(50)
  pageSize!: number;
}

@Controller('consultations')
export class ConsultationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  create(@Body() dto: CreateConsultationDto) {
    return this.prisma.consultationRequest.create({
      data: {
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
        notes: dto.notes ?? '',
      },
      select: { id: true },
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN', 'STAFF')
  @Get()
  list(@Query('status') status?: string) {
    const where =
      status === 'contacted'
        ? { contactedAt: { not: null } }
        : status === 'all'
          ? {}
          : { contactedAt: null };

    return this.prisma.consultationRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
  }

  // Keep customer names and phone numbers out of URLs. GET retains its mobile response.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN', 'STAFF')
  @Post('search')
  @HttpCode(200)
  async search(@Body() input: ConsultationSearchDto) {
    const { page, pageSize, days, status } = input;
    const where: Prisma.ConsultationRequestWhereInput = {};
    if (status !== 'all') where.contactedAt = status === 'pending' ? null : { not: null };
    if (days) {
      const today = dateKeyInTimeZone();
      where.createdAt = {
        gte: new Date(`${addDays(today, 1 - days)}T00:00:00+07:00`),
        lt: new Date(`${addDays(today, 1)}T00:00:00+07:00`),
      };
    }
    const search = input.search.trim();
    if (search) {
      // Escape LIKE wildcards so a literal search cannot match the whole queue.
      const contains = search.replace(/[\\%_]/g, '\\$&');
      where.OR = [
        { customerName: { contains, mode: 'insensitive' } },
        { notes: { contains, mode: 'insensitive' } },
      ];
      const phone = search.replace(/[\s.-]/g, '');
      if (/^\+?\d+$/.test(phone)) {
        where.OR.push({ customerPhone: { contains: phone } });
      }
    }
    const [total, items] = await this.prisma.$transaction([
      this.prisma.consultationRequest.count({ where }),
      this.prisma.consultationRequest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { total, items };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN', 'STAFF')
  @Patch(':id/contacted')
  async markContacted(@Param('id') id: string) {
    await this.prisma.consultationRequest.updateMany({
      where: { id, contactedAt: null },
      data: { contactedAt: new Date() },
    });
    return { success: true };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'ADMIN', 'STAFF')
  @Patch(':id/pending')
  async markPending(@Param('id') id: string) {
    await this.prisma.consultationRequest.updateMany({
      where: { id, contactedAt: { not: null } },
      data: { contactedAt: null },
    });
    return { success: true };
  }
}
