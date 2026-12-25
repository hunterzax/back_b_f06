import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from '@nestjs/common'
import {JwtService} from '@nestjs/jwt'
import {jwtConstants} from './constants'
import {Request} from 'express'
import { PrismaService } from '@prisma/prisma.service'

@Injectable()
export class AuthGuard
  implements CanActivate
{
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
  ) {}

  async canActivate(
    context: ExecutionContext
  ): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest()
    const token =
      this.extractTokenFromHeader(
        request
      )
    if (!token) {
      throw new UnauthorizedException()
    }
    try {
      const payload =
        await this.jwtService.verifyAsync(
          token,
          {
            secret:
              jwtConstants.secret
          }
        )
      // 💡 We're assigning the payload to the request object here
      // so that we can access it in our route handlers
      request['user'] = payload
      
      // console.log('p : ', payload);

      const id_ = payload.sub
      const token_date = new Date(payload.iat * 1000) 
      const account_ = await this.prisma.account.findFirst({
        where:{
          id: id_
        },
        select:{ token_date: true }
      })
      // console.log('token_date : ', token_date);
      // console.log('account_.token_date : ', account_.token_date);
      if (
        new Date(token_date).getTime() !==
        new Date(account_.token_date).getTime()
      ) {
        throw new UnauthorizedException()
      }

    } catch {
      throw new UnauthorizedException()
    }
    return true
  }

  private extractTokenFromHeader(
    request: Request
  ): string | undefined {
    const [type, token] =
      request.headers.authorization?.split(
        ' '
      ) ?? []
    return type === 'Bearer'
      ? token
      : undefined
  }
}
