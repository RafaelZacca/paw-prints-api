import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UserProfileDto } from './dto/user-profile.dto';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: PrismaService;

  const mockPrismaService = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a user if not found', async () => {
      const dto: CreateUserDto = {
        name: 'Test User',
        email: 'test@example.com',
        sub: '123456',
        image: 'test.png',
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

      (prisma.user.create as jest.Mock).mockResolvedValueOnce({ ...dto, id: 1 });

      const result = await service.create(dto);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { sub: dto.sub } });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: dto.email,
          sub: dto.sub,
          name: dto.name,
          image: dto.image,
        },
      });
      expect(result).toEqual({ ...dto, id: 1, petQuantity: 0 });
    });

    it('should return existing user if found', async () => {
      const existingUser = {
        id: 1,
        name: 'Existing User',
        email: 'existing@example.com',
        sub: '654321',
        image: 'existing.png',
        petQuantity: 0,
      };

      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(existingUser);

      const result = await service.create({
        name: existingUser.name,
        email: existingUser.email,
        sub: existingUser.sub,
        image: existingUser.image,
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { sub: existingUser.sub } });
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(result).toEqual(existingUser);
    });
  });

  describe('findOne', () => {
    const profileQuery = {
      where: { id: 1 },
      select: { id: true, name: true, email: true, image: true, createdAt: true, _count: { select: { pets: true } } },
    };
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const profileRow = { id: 1, name: 'Test User', email: 'test@example.com', image: 'test.png', createdAt, _count: { pets: 2 } };

    it('should select only the profile columns and a pet count', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(profileRow);

      await service.findOne(1);

      expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.user.findUnique).toHaveBeenCalledWith(profileQuery);
    });

    it('should return exactly the six profile fields, with the pet count as petQuantity', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(profileRow);

      const result = await service.findOne(1);

      expect(result).toBeInstanceOf(UserProfileDto);
      expect(Object.keys(result).sort()).toEqual(['createdAt', 'email', 'id', 'image', 'name', 'petQuantity']);
      expect(result).toEqual({ id: 1, name: 'Test User', email: 'test@example.com', image: 'test.png', createdAt, petQuantity: 2 });
    });

    it('should drop sub, pets and any other column the row carries', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        ...profileRow,
        sub: 'google-sub-123',
        pets: [{ id: 7, userId: 1, name: 'Luna' }],
        futureColumn: 'not for the client',
      });

      const result = await service.findOne(1);

      expect(result).not.toHaveProperty('sub');
      expect(result).not.toHaveProperty('pets');
      expect(result).not.toHaveProperty('_count');
      expect(result).not.toHaveProperty('futureColumn');
      expect(JSON.stringify(result)).not.toContain('google-sub-123');
    });

    it('should keep image as null and count zero pets for a user without picture or pets', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({ ...profileRow, image: null, _count: { pets: 0 } });

      const result = await service.findOne(1);

      expect('image' in result).toBe(true);
      expect(result.image).toBeNull();
      expect(result.petQuantity).toBe(0);
    });

    it('should throw UnauthorizedException when the account no longer exists', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);

      const call = service.findOne(1);

      await expect(call).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(call).rejects.toMatchObject({ response: { message: 'Unauthorized', statusCode: 401 } });
    });

    it('should let a failed lookup propagate', async () => {
      const failure = new Error('database unreachable');
      (prisma.user.findUnique as jest.Mock).mockRejectedValueOnce(failure);

      await expect(service.findOne(1)).rejects.toBe(failure);
    });
  });
});
