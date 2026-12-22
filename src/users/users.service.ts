import { Injectable, UnauthorizedException } from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { UserProfileDto } from './dto/user-profile.dto';
import { PrismaService } from '../shared/prisma/prisma.service';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const { name, email, sub, image } = createUserDto;

    // Check if user already exists
    let user = await this.prisma.user.findUnique({
      where: { sub },
    });

    // If user doesn't exist, create it
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          email,
          sub,
          name,
          image: image,
        },
      });
    }
    return { ...user, petQuantity: 0 };
  }

  async findOne(id: number): Promise<UserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      // Only the profile columns and a count: the pet rows are never loaded.
      select: { id: true, name: true, email: true, image: true, createdAt: true, _count: { select: { pets: true } } },
    });
    // The token check found the account, but it was deleted before this query: answer as for any missing account.
    if (!user) {
      throw new UnauthorizedException();
    }
    // Copied one by one, so nothing else on the row reaches the response.
    return new UserProfileDto({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      createdAt: user.createdAt,
      petQuantity: user._count.pets,
    });
  }
}
