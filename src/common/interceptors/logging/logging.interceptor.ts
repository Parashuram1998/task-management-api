import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, finalize } from 'rxjs';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();

    const { method, originalUrl } = request;
    const startTime = Date.now();

    console.log(`Before handler: ${method} ${originalUrl}`);

    return next.handle().pipe(
      finalize(() => {
        const duration = Date.now() - startTime;

        console.log(`After handler: ${method} ${originalUrl} - ${duration}ms`);
      }),
    );
  }
}
